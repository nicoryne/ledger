use std::sync::Arc;
use tauri::{AppHandle, Manager, Emitter};
use serde::{Deserialize, Serialize};
use tauri_plugin_notification::NotificationExt;

use crate::ollama::{OllamaClient, ChatMsg, Tool, ToolFunction};
use crate::database::Database;

#[derive(Debug, Serialize)]
struct ChatRequest {
    model: String,
    messages: Vec<ChatMsg>,
    stream: bool,
    tools: Option<Vec<Tool>>,
}

#[derive(Debug, Deserialize)]
struct ChatResponse {
    message: Option<ChatResponseMessage>,
    #[allow(dead_code)]
    done: bool,
}

#[derive(Debug, Deserialize)]
struct ChatResponseMessage {
    content: String,
    tool_calls: Option<Vec<crate::ollama::ToolCall>>,
}

#[derive(Debug, Serialize, Clone)]
pub struct AgentLog {
    pub agent_id: String,
    pub step: String,
    pub status: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct AgentEvent {
    pub agent_id: String,
    pub prompt: String,
    pub parent_id: Option<String>,
    pub result_conversation_id: Option<String>,
}

#[tauri::command]
pub async fn spawn_background_agent(
    app: AppHandle,
    ollama: tauri::State<'_, Arc<OllamaClient>>,
    prompt: String,
) -> Result<String, String> {
    let client = ollama.inner().clone();
    let agent_id = uuid::Uuid::new_v4().to_string();
    
    // Emit spawn event
    let _ = app.emit("agent-spawned", AgentEvent {
        agent_id: agent_id.clone(),
        prompt: prompt.clone(),
        parent_id: None,
        result_conversation_id: None,
    });

    // Spawn the async background task so we don't block the frontend
    tauri::async_runtime::spawn(async move {
        let _ = run_autonomous_agent(app, client, agent_id, None, prompt).await;
    });

    Ok("Agent spawned".to_string())
}

use std::pin::Pin;
use std::future::Future;

fn run_autonomous_agent(app: AppHandle, ollama: Arc<OllamaClient>, agent_id: String, parent_id: Option<String>, prompt: String) -> Pin<Box<dyn Future<Output = Result<String, String>> + Send>> {
    Box::pin(async move {
        println!("Starting autonomous background agent with prompt: {}", prompt);
        let _ = app.emit("agent-log", AgentLog { agent_id: agent_id.clone(), step: "Initializing Agent...".to_string(), status: "active".to_string() });
        
        let sys_prompt = "You are an autonomous background agent. You have access to the user's workspace, files, and emails. Use your tools to fulfill the user's request. You can also use the `spawn_sub_agent` tool to delegate complex parallel tasks to child agents. When you are finished, output the final summarized results. Do NOT ask questions, as you are running in the background. If you encounter an error, report it.";
    
    let mut messages = vec![
        ChatMsg {
            role: "system".to_string(),
            content: sys_prompt.to_string(),
            tool_calls: None,
        },
        ChatMsg {
            role: "user".to_string(),
            content: prompt.clone(),
            tool_calls: None,
        }
    ];

    let tools = vec![
        Tool {
            tool_type: "function".to_string(),
            function: ToolFunction {
                name: "search_workspace_knowledge".to_string(),
                description: "Search local project files for relevant information.".to_string(),
                parameters: serde_json::json!({
                    "type": "object",
                    "properties": { "query": { "type": "string" } },
                    "required": ["query"]
                }),
            }
        },
        Tool {
            tool_type: "function".to_string(),
            function: ToolFunction {
                name: "get_recent_emails".to_string(),
                description: "Fetch recent unread emails.".to_string(),
                parameters: serde_json::json!({
                    "type": "object",
                    "properties": { "limit": { "type": "integer" } },
                    "required": ["limit"]
                }),
            }
        },
        Tool {
            tool_type: "function".to_string(),
            function: ToolFunction {
                name: "spawn_sub_agent".to_string(),
                description: "Spawn a child agent to work on a specific sub-task. The child agent runs independently and will return its final report to you when it finishes.".to_string(),
                parameters: serde_json::json!({
                    "type": "object",
                    "properties": { "task": { "type": "string" } },
                    "required": ["task"]
                }),
            }
        }
    ];

    let mut loop_count = 0;
    let mut final_content = String::new();

    loop {
        if loop_count > 10 {
            final_content = "Agent timed out after 10 loops.".to_string();
            break;
        }
        loop_count += 1;

        let req = ChatRequest {
            model: "llama3.2:3b".to_string(),
            messages: messages.clone(),
            stream: false,
            tools: Some(tools.clone()),
        };

        let _ = app.emit("agent-log", AgentLog { agent_id: agent_id.clone(), step: "Thinking...".to_string(), status: "active".to_string() });

        let url = format!("{}/api/chat", ollama.base_url);
        let resp = match ollama.client.post(&url).json(&req).send().await {
            Ok(r) => r,
            Err(e) => {
                let err_str = e.to_string();
                let _ = app.emit("agent-log", AgentLog { agent_id: agent_id.clone(), step: format!("Error: {}", err_str), status: "error".to_string() });
                return Err(err_str);
            }
        };

        if let Ok(chat_resp) = resp.json::<ChatResponse>().await {
            if let Some(msg) = chat_resp.message {
                if let Some(tool_calls) = msg.tool_calls {
                    messages.push(ChatMsg {
                        role: "assistant".to_string(),
                        content: msg.content.clone(),
                        tool_calls: Some(tool_calls.clone()),
                    });

                    // Execute tools
                    for tc in tool_calls {
                        let name = tc.function.name;
                        let _ = app.emit("agent-log", AgentLog { agent_id: agent_id.clone(), step: format!("Executing tool: {}", name), status: "active".to_string() });
                        
                        let result_str = if name == "get_recent_emails" {
                            let limit = tc.function.arguments.get("limit").and_then(|v| v.as_i64()).unwrap_or(5);
                            let db = app.state::<Database>();
                            match db.get_email_summaries("INBOX", limit, 0) {
                                Ok(emails) => {
                                    let mut s = String::new();
                                    for e in emails { s.push_str(&format!("From:{}\nSubj:{}\n\n", e.from_addr, e.subject)); }
                                    if s.is_empty() { "No emails".to_string() } else { s }
                                }
                                Err(e) => e
                            }
                        } else if name == "search_workspace_knowledge" {
                            let query = tc.function.arguments.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let store = app.state::<Arc<crate::memory::VectorStore>>();
                            let ollama_state = app.state::<Arc<OllamaClient>>();
                            match crate::memory::search_memory(store, ollama_state, query, Some(3)).await {
                                Ok(results) => {
                                    let mut s = String::new();
                                    for r in results { s.push_str(&format!("[{}]\n{}\n\n", r.id, r.content)); }
                                    if s.is_empty() { "No results".to_string() } else { s }
                                }
                                Err(e) => e
                            }
                        } else if name == "spawn_sub_agent" {
                            let task = tc.function.arguments.get("task").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let child_id = uuid::Uuid::new_v4().to_string();
                            let _ = app.emit("agent-spawned", AgentEvent {
                                agent_id: child_id.clone(),
                                prompt: task.clone(),
                                parent_id: Some(agent_id.clone()),
                                result_conversation_id: None,
                            });
                            let _ = app.emit("agent-log", AgentLog { agent_id: agent_id.clone(), step: format!("Waiting for child agent {}...", child_id), status: "active".to_string() });
                            
                            match run_autonomous_agent(app.clone(), ollama.clone(), child_id, Some(agent_id.clone()), task).await {
                                Ok(child_result) => format!("Child Agent Finished. Report:\n{}", child_result),
                                Err(e) => format!("Child Agent Failed: {}", e)
                            }
                        } else {
                            "Unknown tool".to_string()
                        };

                        messages.push(ChatMsg {
                            role: "tool".to_string(),
                            content: result_str,
                            tool_calls: None,
                        });
                    }
                } else {
                    // No tools called, agent is done
                    final_content = msg.content;
                    break;
                }
            } else {
                break;
            }
        } else {
            break;
        }
    }

    // Save final content to the DB as a background conversation
    let db = app.state::<Database>();
    let cid = uuid::Uuid::new_v4().to_string();
    let title = format!("Task: {}", prompt.chars().take(30).collect::<String>());
    let _ = db.create_conversation(&cid, &title);
    
    let _ = db.insert_message(&uuid::Uuid::new_v4().to_string(), &cid, "user", &prompt, &chrono::Utc::now().to_rfc3339());
    let _ = db.insert_message(&uuid::Uuid::new_v4().to_string(), &cid, "assistant", &final_content, &chrono::Utc::now().to_rfc3339());

    let _ = app.emit("agent-log", AgentLog { agent_id: agent_id.clone(), step: "Task Complete".to_string(), status: "done".to_string() });
    
    // Emit complete event
    let _ = app.emit("agent-complete", AgentEvent {
        agent_id: agent_id.clone(),
        prompt: prompt.clone(),
        parent_id: parent_id.clone(),
        result_conversation_id: Some(cid.clone()),
    });

    // Send a system notification only for root agents
    if parent_id.is_none() {
        let _ = app.notification()
            .builder()
            .title("Agent Finished")
            .body(&title)
            .show();
            
        let _ = app.emit("radar-alert", format!("Background task finished: {}", title));
    }

    Ok(final_content)
    })
}
