use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::database::Database;
use crate::ollama::{chat_completion, ChatMsg, OllamaClient};

#[derive(serde::Deserialize, Debug)]
struct RadarEval {
    urgent: bool,
    summary: String,
}

pub fn start_radar_agent(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(60));
        loop {
            interval.tick().await;

            let db = app.state::<Database>();
            let ollama = app.state::<Arc<OllamaClient>>();

            // Auto-fetch new emails from IMAP in the background
            let _ = crate::email::poll_emails(app.clone(), db.clone(), Some("INBOX".to_string())).await;

            let emails = match db.get_unprocessed_emails(5) {
                Ok(e) => e,
                Err(_) => continue,
            };

            if emails.is_empty() {
                continue;
            }

            let profile_facts = db.get_profile_facts().unwrap_or_default();
            let profile_str = if profile_facts.is_empty() {
                "".to_string()
            } else {
                format!("USER PROFILE FACTS:\n{}\n\n", profile_facts.join("\n"))
            };

            for email in emails {
                // Mark as processed immediately so it's not evaluated again if LLM fails
                let _ = db.mark_email_processed(email.id);

                let prompt = format!(
                    "{}You are the Radar Agent. Your job is to evaluate incoming emails and alert the user ONLY if the email is urgent or highly relevant. \
                    An email is urgent if it contains time-sensitive action items, alerts, emergencies, or relates heavily to the user's profile. \
                    \n\n\
                    Email Subject: {}\n\
                    Email From: {}\n\
                    Email Body: {}\n\
                    \n\n\
                    Analyze this email. Return ONLY a valid JSON object matching exactly this format: {{\"urgent\": true/false, \"summary\": \"1-sentence summary\"}}",
                    profile_str,
                    email.subject,
                    email.from_addr,
                    email.body_text.chars().take(2000).collect::<String>()
                );

                let messages = vec![ChatMsg {
                    role: "user".to_string(),
                    content: prompt,
                    tool_calls: None,
                }];

                // Ask llama3.2:3b because it's fast
                if let Ok(response) = chat_completion(&ollama, messages, "llama3.2:3b").await {
                    let cleaned = response.replace("```json", "").replace("```", "").trim().to_string();
                    if let Ok(eval) = serde_json::from_str::<RadarEval>(&cleaned) {
                        if eval.urgent {
                            // 1. Send native OS notification
                            let _ = app.notification()
                                .builder()
                                .title("Radar Alert 📡")
                                .body(&eval.summary)
                                .show();

                            // 2. Emit event to frontend for in-app banner
                            let _ = app.emit("radar-alert", eval.summary.clone());
                        }
                    }
                }
            }
        }
    });
}
