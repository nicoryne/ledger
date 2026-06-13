use crate::database::Database;
use crate::ollama::OllamaClient;
use serde::Deserialize;
use std::sync::Arc;
use tauri::{AppHandle, Manager};

#[derive(Debug, Deserialize)]
struct ExtractedEntities {
    people: Vec<String>,
    dates: Vec<String>,
    projects: Vec<String>,
    amounts: Vec<String>,
}

#[tauri::command]
pub async fn auto_tag_content(
    app: AppHandle,
    source_id: String,
    source_type: String, // 'file', 'email', 'conversation'
    content: String,
) -> Result<(), String> {
    // Truncate content to avoid overwhelming the model
    let text = if content.len() > 8000 {
        content[..8000].to_string()
    } else {
        content.clone()
    };

    let prompt = format!(
        "Extract key entities from the following text. Return ONLY a valid JSON object with arrays of strings for 'people', 'dates', 'projects', and 'amounts'. If none exist, use empty arrays.\n\nText:\n{}",
        text
    );

    let ollama = app.state::<Arc<OllamaClient>>();
    
    // We use send_ollama_message from the client, or we can just make an HTTP request directly
    let url = format!("{}/api/chat", ollama.base_url);
    let req = serde_json::json!({
        "model": "llama3.2:3b",
        "messages": [
            { "role": "system", "content": "You are a data extraction bot. Output only raw JSON matching the schema." },
            { "role": "user", "content": prompt }
        ],
        "stream": false,
        "format": "json" // Force JSON output
    });

    let resp = ollama.client.post(&url).json(&req).send().await;
    match resp {
        Ok(r) => {
            if let Ok(json_resp) = r.json::<serde_json::Value>().await {
                if let Some(msg) = json_resp.get("message") {
                    if let Some(content_str) = msg.get("content").and_then(|v| v.as_str()) {
                        if let Ok(entities) = serde_json::from_str::<ExtractedEntities>(content_str) {
                            let db = app.state::<Database>();
                            if let Ok(conn) = db.conn.lock() {
                                // Save People
                                for person in entities.people {
                                    let _ = conn.execute(
                                        "INSERT INTO entities (source_id, source_type, entity_type, entity_value) VALUES (?1, ?2, 'person', ?3)",
                                        rusqlite::params![source_id, source_type, person]
                                    );
                                }
                                // Save Dates
                                for date in entities.dates {
                                    let _ = conn.execute(
                                        "INSERT INTO entities (source_id, source_type, entity_type, entity_value) VALUES (?1, ?2, 'date', ?3)",
                                        rusqlite::params![source_id, source_type, date]
                                    );
                                }
                                // Save Projects
                                for proj in entities.projects {
                                    let _ = conn.execute(
                                        "INSERT INTO entities (source_id, source_type, entity_type, entity_value) VALUES (?1, ?2, 'project', ?3)",
                                        rusqlite::params![source_id, source_type, proj]
                                    );
                                }
                                // Save Amounts
                                for amount in entities.amounts {
                                    let _ = conn.execute(
                                        "INSERT INTO entities (source_id, source_type, entity_type, entity_value) VALUES (?1, ?2, 'amount', ?3)",
                                        rusqlite::params![source_id, source_type, amount]
                                    );
                                }
                            };
                        }
                    }
                }
            }
        }
        Err(e) => {
            return Err(format!("Extraction failed: {}", e));
        }
    }

    Ok(())
}
