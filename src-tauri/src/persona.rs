use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

/// The persona configuration — describes the user's communication style.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Persona {
    /// Display name for the user.
    pub name: String,
    /// Overall tone description (e.g., "professional but warm").
    pub tone: String,
    /// Specific communication rules/preferences.
    pub rules: Vec<String>,
    /// Background context about the user's role/work.
    pub context: String,
}

impl Default for Persona {
    fn default() -> Self {
        Persona {
            name: "User".to_string(),
            tone: "Professional and clear".to_string(),
            rules: vec![
                "Be concise and direct".to_string(),
                "Use structured formatting when appropriate".to_string(),
            ],
            context: String::new(),
        }
    }
}

/// Thread-safe wrapper for the persona file path.
pub struct PersonaStore {
    pub path: PathBuf,
    pub cache: Mutex<Option<Persona>>,
}

impl PersonaStore {
    pub fn new(app_data_dir: &PathBuf) -> Self {
        PersonaStore {
            path: app_data_dir.join("persona.json"),
            cache: Mutex::new(None),
        }
    }

    /// Load the persona from disk, or return defaults if file doesn't exist.
    pub fn load(&self) -> Result<Persona, String> {
        // Check cache first
        if let Ok(guard) = self.cache.lock() {
            if let Some(ref persona) = *guard {
                return Ok(persona.clone());
            }
        }

        let persona = if self.path.exists() {
            let content = std::fs::read_to_string(&self.path)
                .map_err(|e| format!("Failed to read persona file: {}", e))?;
            serde_json::from_str::<Persona>(&content).unwrap_or_default()
        } else {
            Persona::default()
        };

        // Update cache
        if let Ok(mut guard) = self.cache.lock() {
            *guard = Some(persona.clone());
        }

        Ok(persona)
    }

    /// Save the persona to disk and update cache.
    pub fn save(&self, persona: &Persona) -> Result<(), String> {
        // Ensure parent directory exists
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create persona directory: {}", e))?;
        }

        let json = serde_json::to_string_pretty(persona)
            .map_err(|e| format!("Failed to serialize persona: {}", e))?;

        std::fs::write(&self.path, json)
            .map_err(|e| format!("Failed to write persona file: {}", e))?;

        // Update cache
        if let Ok(mut guard) = self.cache.lock() {
            *guard = Some(persona.clone());
        }

        Ok(())
    }

    /// Build a system prompt fragment from the persona.
    #[allow(dead_code)]
    pub fn to_prompt(&self) -> String {
        match self.load() {
            Ok(persona) => {
                let mut parts = Vec::new();
                if !persona.name.is_empty() {
                    parts.push(format!("The user's name is {}.", persona.name));
                }
                if !persona.tone.is_empty() {
                    parts.push(format!("Communication tone: {}.", persona.tone));
                }
                if !persona.context.is_empty() {
                    parts.push(format!("Background: {}", persona.context));
                }
                if !persona.rules.is_empty() {
                    parts.push("Communication rules:".to_string());
                    for rule in &persona.rules {
                        parts.push(format!("- {}", rule));
                    }
                }
                parts.join("\n")
            }
            Err(_) => String::new(),
        }
    }
}

// ── Tauri Commands ───────────────────────────────────────────────────

/// Get the current persona configuration.
#[tauri::command]
pub fn get_persona(store: State<'_, PersonaStore>) -> Result<Persona, String> {
    store.load()
}

/// Update the persona configuration.
#[tauri::command]
pub fn update_persona(store: State<'_, PersonaStore>, persona: Persona) -> Result<(), String> {
    store.save(&persona)
}

use std::sync::Arc;
use crate::database::Database;
use crate::ollama::{OllamaClient, ChatRequest, ChatMsg, ChatResponse};

#[derive(Debug, Deserialize)]
struct ExtractedPersona {
    tone: String,
    rules: Vec<String>,
}

#[tauri::command]
pub async fn extract_persona(
    model_name: String,
    store: State<'_, PersonaStore>,
    db: State<'_, Database>,
    ollama: State<'_, Arc<OllamaClient>>,
) -> Result<(), String> {
    // Fetch recent sent emails
    let emails = db.get_email_summaries("[Gmail]/Sent Mail", 15, 0)
        .map_err(|e| format!("DB error: {}", e))?;
        
    if emails.is_empty() {
        return Err("No sent emails found to analyze. Try syncing your emails first.".to_string());
    }

    let mut examples = String::new();
    for e in emails {
        examples.push_str(&format!("Subject: {}\nSnippet: {}\n\n", e.subject, e.snippet));
    }

    let prompt = format!(
        "Analyze the following recent sent emails written by the user. 
Extract the user's communication style into a JSON object with two fields: 
1. 'tone': a short string describing the tone (e.g. 'Professional but casual', 'Brief and direct').
2. 'rules': an array of strings representing strict behavioral and formatting rules to mimic this user.
Do not output anything other than raw valid JSON. No markdown formatting.

Emails:
{}
", examples
    );

    let req = ChatRequest {
        model: model_name,
        messages: vec![
            ChatMsg {
                role: "system".to_string(),
                content: "You are an expert at extracting writing style profiles into JSON format. Output ONLY raw valid JSON.".to_string(),
                tool_calls: None,
            },
            ChatMsg {
                role: "user".to_string(),
                content: prompt,
                tool_calls: None,
            }
        ],
        stream: false,
        tools: None,
    };

    let url = format!("{}/api/chat", ollama.base_url);
    let resp = ollama.client.post(&url).json(&req).send().await
        .map_err(|e| format!("Failed to call ollama: {}", e))?;
        
    let text = resp.text().await.map_err(|e| e.to_string())?;
    let mut extracted = String::new();
    
    if let Ok(parsed) = serde_json::from_str::<ChatResponse>(&text) {
        if let Some(msg) = parsed.message {
            extracted.push_str(&msg.content);
        }
    } else {
        // stream=false might still return line-delimited json in some ollama versions
        for line in text.lines() {
            if let Ok(parsed) = serde_json::from_str::<ChatResponse>(line) {
                if let Some(msg) = parsed.message {
                    extracted.push_str(&msg.content);
                }
            }
        }
    }
    
    let clean_json = extracted.trim().trim_start_matches("```json").trim_end_matches("```").trim();
    let parsed: ExtractedPersona = serde_json::from_str(clean_json)
        .map_err(|e| format!("Failed to parse JSON from AI: {}\nRaw: {}", e, clean_json))?;

    let mut current = store.load()?;
    current.tone = parsed.tone;
    current.rules = parsed.rules;
    store.save(&current)?;

    Ok(())
}
