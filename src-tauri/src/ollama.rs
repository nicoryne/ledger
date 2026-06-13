use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sysinfo::System;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub fn get_system_memory() -> u64 {
    let mut sys = System::new_all();
    sys.refresh_memory();
    sys.total_memory()
}
use std::sync::Arc;

/// Shared HTTP client for Ollama API calls.
pub struct OllamaClient {
    pub client: Client,
    pub base_url: String,
}

impl OllamaClient {
    pub fn new() -> Self {
        OllamaClient {
            client: Client::new(),
            base_url: "http://localhost:11434".to_string(),
        }
    }
}

// ── Types ────────────────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct OllamaStatus {
    pub running: bool,
    pub models: Vec<String>,
}

#[derive(Debug, Serialize)]
struct EmbedRequest {
    model: String,
    input: String,
}

#[derive(Debug, Deserialize)]
struct EmbedResponse {
    embeddings: Vec<Vec<f32>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ChatMsg {
    pub role: String,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<Vec<ToolCall>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ToolCall {
    pub function: ToolCallFunction,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ToolCallFunction {
    pub name: String,
    pub arguments: Value,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Tool {
    #[serde(rename = "type")]
    pub tool_type: String,
    pub function: ToolFunction,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ToolFunction {
    pub name: String,
    pub description: String,
    pub parameters: Value,
}

#[derive(Debug, Serialize)]
pub struct ChatRequest {
    pub model: String,
    pub messages: Vec<ChatMsg>,
    pub stream: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tools: Option<Vec<Tool>>,
}

#[derive(Debug, Deserialize)]
pub struct ChatResponse {
    pub message: Option<ChatResponseMessage>,
    #[serde(default)]
    pub done: bool,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ChatResponseMessage {
    #[allow(dead_code)]
    pub role: String,
    pub content: String,
    pub tool_calls: Option<Vec<ToolCall>>,
}

#[derive(Debug, Deserialize)]
struct OllamaTagsResponse {
    models: Option<Vec<OllamaModelEntry>>,
}

#[derive(Debug, Deserialize)]
struct OllamaModelEntry {
    name: String,
}

// ── Ollama API functions ─────────────────────────────────────────────

/// Check if Ollama is running and which models are available.
pub async fn check_status(client: &OllamaClient) -> OllamaStatus {
    let url = format!("{}/api/tags", client.base_url);
    match client.client.get(&url).send().await {
        Ok(resp) => {
            if let Ok(tags) = resp.json::<OllamaTagsResponse>().await {
                let models = tags
                    .models
                    .unwrap_or_default()
                    .into_iter()
                    .map(|m| m.name)
                    .collect();
                OllamaStatus {
                    running: true,
                    models,
                }
            } else {
                OllamaStatus {
                    running: true,
                    models: vec![],
                }
            }
        }
        Err(_) => OllamaStatus {
            running: false,
            models: vec![],
        },
    }
}

/// Generate an embedding for a single text using nomic-embed-text.
pub async fn generate_embedding(client: &OllamaClient, text: &str) -> Result<Vec<f32>, String> {
    let url = format!("{}/api/embed", client.base_url);
    let req = EmbedRequest {
        model: "nomic-embed-text".to_string(),
        input: text.to_string(),
    };

    let resp = client
        .client
        .post(&url)
        .json(&req)
        .send()
        .await
        .map_err(|e| format!("Ollama embed request failed: {}", e))?;

    let body = resp
        .json::<EmbedResponse>()
        .await
        .map_err(|e| format!("Failed to parse embed response: {}", e))?;

    body.embeddings
        .into_iter()
        .next()
        .ok_or_else(|| "No embeddings returned".to_string())
}

/// Send a chat completion request (non-streaming) and return the full response.
pub async fn chat_completion(
    client: &OllamaClient,
    messages: Vec<ChatMsg>,
    model: &str,
) -> Result<String, String> {
    let url = format!("{}/api/chat", client.base_url);
    let req = ChatRequest {
        model: model.to_string(),
        messages,
        stream: false,
        tools: None,
    };

    let resp = client
        .client
        .post(&url)
        .json(&req)
        .send()
        .await
        .map_err(|e| format!("Ollama chat request failed: {}", e))?;

    let body = resp
        .json::<ChatResponse>()
        .await
        .map_err(|e| format!("Failed to parse chat response: {}", e))?;

    body.message
        .map(|m| m.content)
        .ok_or_else(|| "No message in response".to_string())
}

/// Send a streaming chat request. Collects chunks into a Vec of partial strings.
/// Each entry is the incremental content from that chunk.
pub async fn chat_completion_stream(
    client: &OllamaClient,
    messages: Vec<ChatMsg>,
    model: &str,
) -> Result<Vec<String>, String> {
    use futures::StreamExt;

    let url = format!("{}/api/chat", client.base_url);
    let req = ChatRequest {
        model: model.to_string(),
        messages,
        stream: true,
        tools: None,
    };

    let resp = client
        .client
        .post(&url)
        .json(&req)
        .send()
        .await
        .map_err(|e| format!("Ollama stream request failed: {}", e))?;

    let mut stream = resp.bytes_stream();
    let mut chunks: Vec<String> = Vec::new();
    let mut buffer = String::new();

    while let Some(item) = stream.next().await {
        let bytes = item.map_err(|e| format!("Stream error: {}", e))?;
        buffer.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(idx) = buffer.find('\n') {
            let line = buffer[..idx].to_string();
            buffer = buffer[idx + 1..].to_string();
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            if let Ok(parsed) = serde_json::from_str::<ChatResponse>(line) {
                if let Some(err_msg) = parsed.error {
                    return Err(err_msg);
                }
                if let Some(msg) = parsed.message {
                    if !msg.content.is_empty() {
                        chunks.push(msg.content);
                    }
                }
                if parsed.done {
                    return Ok(chunks);
                }
            }
        }
    }

    Ok(chunks)
}

// ── Tauri Commands ───────────────────────────────────────────────────

/// Check Ollama connection status and available models.
#[tauri::command]
pub async fn check_ollama(ollama: State<'_, Arc<OllamaClient>>) -> Result<OllamaStatus, String> {
    Ok(check_status(&ollama).await)
}

/// Send a chat message through the full pipeline:
/// 1. Build system prompt with persona + RAG context
/// 2. Send to Ollama for streaming response
/// 3. Return the full assembled response
///
/// RAG context injection happens here — the `context` parameter contains
/// pre-fetched relevant memories from LanceDB.
#[tauri::command]
pub async fn ollama_chat(
    ollama: State<'_, Arc<OllamaClient>>,
    user_message: String,
    conversation_history: Vec<ChatMsg>,
    persona_prompt: String,
    rag_context: String,
    model_name: String,
) -> Result<String, String> {
    // Build the system prompt
    let mut system_parts = vec!["You are Project Ledger, an offline-first AI assistant with an editorial, professional tone.".to_string()];

    if !persona_prompt.is_empty() {
        system_parts.push(format!("\n\nUser Persona:\n{}", persona_prompt));
    }

    if !rag_context.is_empty() {
        system_parts.push(format!(
            "\n\nRelevant context from past conversations and emails:\n{}",
            rag_context
        ));
    }

    let system_prompt = system_parts.join("");

    // Build message array
    let mut messages = vec![ChatMsg {
        role: "system".to_string(),
        content: system_prompt,
        tool_calls: None,
    }];

    // Add conversation history (last N messages for context window)
    let history_limit = conversation_history.len().min(20);
    let start = conversation_history.len().saturating_sub(history_limit);
    for msg in &conversation_history[start..] {
        messages.push(msg.clone());
    }

    // Add the current user message
    messages.push(ChatMsg {
        role: "user".to_string(),
        content: user_message,
        tool_calls: None,
    });

    // Try streaming, fall back to non-streaming
    match chat_completion_stream(&ollama, messages.clone(), &model_name).await {
        Ok(chunks) => Ok(chunks.join("")),
        Err(e) => {
            // Try non-streaming as fallback
            match chat_completion(&ollama, messages, &model_name).await {
                Ok(response) => Ok(response),
                Err(_) => Err(format!("Ollama is not available: {}", e)),
            }
        }
    }
}

/// Generate an embedding for a text via Ollama.
#[tauri::command]
pub async fn ollama_embed(
    ollama: State<'_, Arc<OllamaClient>>,
    text: String,
) -> Result<Vec<f32>, String> {
    generate_embedding(&ollama, &text).await
}

/// Streaming chat command — emits Tauri events per token chunk.
/// The frontend listens on `ollama-stream-chunk` for each partial token
/// and `ollama-stream-done` when the response is fully generated.
#[tauri::command]
pub async fn ollama_chat_stream(
    app: AppHandle,
    ollama: State<'_, Arc<OllamaClient>>,
    user_message: String,
    conversation_history: Vec<ChatMsg>,
    persona_prompt: String,
    rag_context: String,
    model_name: String,
    disable_tools: bool,
) -> Result<String, String> {
    use futures::StreamExt;

    // Build the system prompt (same as ollama_chat)
    let mut system_parts = vec!["You are Project Ledger, an offline-first AI assistant with an editorial, professional tone.".to_string()];

    if !persona_prompt.is_empty() {
        system_parts.push(format!("\n\nUser Persona:\n{}", persona_prompt));
    }

    if !rag_context.is_empty() {
        system_parts.push(format!(
            "\n\nRelevant context from past conversations and emails:\n{}",
            rag_context
        ));
    }

    let system_prompt = system_parts.join("");

    // Build message array
    let mut messages = vec![ChatMsg {
        role: "system".to_string(),
        content: system_prompt,
        tool_calls: None,
    }];

    let history_limit = conversation_history.len().min(20);
    let start = conversation_history.len().saturating_sub(history_limit);
    for msg in &conversation_history[start..] {
        let mut cloned = msg.clone();
        cloned.tool_calls = None; // clear just in case
        messages.push(cloned);
    }

    messages.push(ChatMsg {
        role: "user".to_string(),
        content: user_message,
        tool_calls: None,
    });

    let tools: Vec<Tool> = serde_json::from_value(serde_json::json!([
        {
            "type": "function",
            "function": {
                "name": "get_recent_emails",
                "description": "Fetch the user's most recent unread or important emails from their inbox.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "limit": { "type": "integer", "description": "Number of emails to fetch (max 10)" }
                    },
                    "required": ["limit"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "search_workspace_knowledge",
                "description": "Search the user's local indexed workspace files (code, markdown, notes, documents) to answer highly specific questions about their projects.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string", "description": "The search query to find in local files" }
                    },
                    "required": ["query"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "search_files",
                "description": "Search for local files or Google Drive files matching a query.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string" }
                    },
                    "required": ["query"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "send_email",
                "description": "Send an email. Can only be used once per message to avoid spam.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "to": { "type": "string" },
                        "subject": { "type": "string" },
                        "body": { "type": "string" }
                    },
                    "required": ["to", "subject", "body"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "create_gdrive_file",
                "description": "Create a text file in Google Drive. Can only be used once per message.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "name": { "type": "string" },
                        "content": { "type": "string" }
                    },
                    "required": ["name", "content"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "read_local_file",
                "description": "Read the exact string contents of a local file on disk.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Absolute path to the file" }
                    },
                    "required": ["path"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "edit_local_file",
                "description": "Edit or create a file on disk by overwriting its contents entirely.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Absolute path to the file" },
                        "content": { "type": "string", "description": "The complete new string contents of the file" }
                    },
                    "required": ["path", "content"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "run_terminal_command",
                "description": "Run a shell/terminal command locally.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "command": { "type": "string", "description": "The exact shell command to execute" },
                        "cwd": { "type": "string", "description": "The absolute path to the directory to run it in" }
                    },
                    "required": ["command", "cwd"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "get_calendar_events",
                "description": "Get upcoming events from the user's Google Calendar.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "time_min": { "type": "string", "description": "Optional RFC3339 start time" },
                        "max_results": { "type": "integer", "description": "Optional max results to fetch" }
                    }
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "create_calendar_event",
                "description": "Create a new event in Google Calendar, optionally with a Google Meet link.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "summary": { "type": "string", "description": "Title of the event" },
                        "description": { "type": "string", "description": "Description of the event" },
                        "start_time": { "type": "string", "description": "RFC3339 start time (e.g. 2026-06-13T15:00:00Z)" },
                        "end_time": { "type": "string", "description": "RFC3339 end time" },
                        "create_meet": { "type": "boolean", "description": "Whether to auto-generate a Google Meet video conference link" }
                    },
                    "required": ["summary", "description", "start_time", "end_time", "create_meet"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "search_web",
                "description": "Search the internet for real-time information using DuckDuckGo Lite. Use this when the user asks a question that requires up-to-date web knowledge.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": { "type": "string", "description": "The search query" }
                    },
                    "required": ["query"]
                }
            }
        }
    ])).unwrap();

    let mut full_response = String::new();
    let mut loop_count = 0;

    loop {
        if loop_count > 5 {
            let limit_msg = "\n\n[ACTION:CONTINUE_TOOLS]\n\n";
            full_response.push_str(limit_msg);
            let _ = app.emit("ollama-stream-chunk", limit_msg);
            let _ = app.emit("ollama-stream-done", &full_response);
            return Ok(full_response);
        }
        loop_count += 1;
        // Start streaming request
        let url = format!("{}/api/chat", ollama.base_url);
        let req = ChatRequest {
            model: model_name.clone(),
            messages: messages.clone(),
            stream: true,
            tools: if disable_tools { None } else { Some(tools.clone()) },
        };

        let resp = match ollama
            .client
            .post(&url)
            .json(&req)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => return Err(format!("Ollama stream request failed: {}", e)),
        };

        let mut stream = resp.bytes_stream();
        let mut buffer = String::new();
        let mut loop_tool_calls: Option<Vec<ToolCall>> = None;
        let mut round_content = String::new();

        while let Some(item) = stream.next().await {
            let bytes = item.map_err(|e| format!("Stream error: {}", e))?;
            buffer.push_str(&String::from_utf8_lossy(&bytes));

            while let Some(idx) = buffer.find('\n') {
                let line = buffer[..idx].to_string();
                buffer = buffer[idx + 1..].to_string();
                let line = line.trim();
                if line.is_empty() {
                    continue;
                }
                if let Ok(parsed) = serde_json::from_str::<ChatResponse>(line) {
                    if let Some(err_msg) = parsed.error {
                        let _ = app.emit("ollama-stream-done", &format!("Error: {}", err_msg));
                        return Err(err_msg);
                    }
                    if let Some(msg) = parsed.message {
                        if !msg.content.is_empty() {
                            round_content.push_str(&msg.content);
                            full_response.push_str(&msg.content);
                            // Emit each chunk to the frontend
                            let _ = app.emit("ollama-stream-chunk", &msg.content);
                        }
                        if let Some(tc) = msg.tool_calls {
                            loop_tool_calls = Some(tc);
                        }
                    }
                    if parsed.done {
                        break;
                    }
                }
            }
        }

        // Attempt manual tool parsing if the model hallucinated JSON text instead of native tool_calls
        if loop_tool_calls.is_none() {
            let trimmed = round_content.trim();
            if trimmed.starts_with('{') && trimmed.ends_with('}') {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed) {
                    if val.get("name").is_some() {
                        // Create a synthetic ToolCall
                        if let Ok(tc) = serde_json::from_value::<crate::ollama::ToolCall>(serde_json::json!({
                            "function": val
                        })) {
                            loop_tool_calls = Some(vec![tc]);
                        }
                    }
                }
            }
        }

        // If tools were called, execute them and loop
        if let Some(tc) = loop_tool_calls {
            use tauri::Manager;
            messages.push(ChatMsg {
                role: "assistant".to_string(),
                content: round_content.clone(),
                tool_calls: Some(tc.clone()),
            });

            for call in tc {
                let _ = app.emit("ollama-stream-chunk", &format!("\n*(System: Executing tool `{}`)*\n", call.function.name));
                
                let result_str = if call.function.name == "get_recent_emails" {
                    let limit = call.function.arguments.get("limit").and_then(|v| v.as_i64()).unwrap_or(5);
                    let db = app.state::<crate::database::Database>();
                    match db.get_email_summaries("INBOX", limit, 0) {
                        Ok(emails) => {
                            let mut s = String::new();
                            for e in emails {
                                s.push_str(&format!("From: {}\nSubject: {}\nDate: {}\nSnippet: {}\n\n", e.from_addr, e.subject, e.date, e.snippet));
                            }
                            if s.is_empty() { "No recent emails found.".to_string() } else { s }
                        }
                        Err(e) => format!("Failed to read emails: {}", e)
                    }
                } else if call.function.name == "search_workspace_knowledge" {
                    let query = call.function.arguments.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let store = app.state::<std::sync::Arc<crate::memory::VectorStore>>();
                    let ollama_client = app.state::<std::sync::Arc<crate::ollama::OllamaClient>>();
                    match crate::memory::search_memory(store.clone(), ollama_client.clone(), query, Some(5)).await {
                        Ok(results) => {
                            let mut s = String::new();
                            for r in results {
                                s.push_str(&format!("[File: {}]\n{}\n\n", r.id, r.content));
                            }
                            if s.is_empty() { "No relevant workspace files found.".to_string() } else { s }
                        }
                        Err(e) => format!("Failed to search workspace knowledge: {}", e)
                    }
                } else if call.function.name == "search_files" {
                    let query = call.function.arguments.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    match crate::gdrive::list_gdrive_files(app.clone(), Some(query)).await {
                        Ok(files) => {
                            let mut s = String::new();
                            for f in files.into_iter().take(10) {
                                s.push_str(&format!("Name: {}\nType: {}\nID: {}\n\n", f.name, f.mime_type, f.id));
                            }
                            if s.is_empty() { "No files found matching query.".to_string() } else { s }
                        }
                        Err(e) => format!("Failed to search Google Drive: {}", e)
                    }
                } else if call.function.name == "create_gdrive_file" {
                    let gdrive_name = call.function.arguments.get("name").and_then(|v| v.as_str()).unwrap_or("untitled.txt");
                    let gdrive_content = call.function.arguments.get("content").and_then(|v| v.as_str()).unwrap_or("");
                    
                    let _ = app.emit("ollama-stream-chunk", &format!("\n*(Creating Google Drive file: **{}**)*\n", gdrive_name));
                    match crate::gdrive::create_gdrive_file(&app, gdrive_name, gdrive_content).await {
                        Ok(file_id) => format!("Google Drive file created successfully. File ID: {}", file_id),
                        Err(e) => format!("Failed to create Google Drive file: {}", e)
                    }
                } else if call.function.name == "read_local_file" {
                    let path = call.function.arguments.get("path").and_then(|v| v.as_str()).unwrap_or("");
                    match std::fs::read_to_string(path) {
                        Ok(c) => c,
                        Err(e) => format!("Failed to read file: {}", e),
                    }
                } else if call.function.name == "edit_local_file" {
                    let path = call.function.arguments.get("path").and_then(|v| v.as_str()).unwrap_or("");
                    let content = call.function.arguments.get("content").and_then(|v| v.as_str()).unwrap_or("");
                    
                    // EMIT SANDBOX REQUEST AND AWAIT APPROVAL
                    let req_id = uuid::Uuid::new_v4().to_string();
                    let (tx, rx) = tokio::sync::oneshot::channel();
                    {
                        let state = app.state::<crate::sandbox::SandboxState>();
                        let mut map = state.pending_requests.lock().await;
                        map.insert(req_id.clone(), tx);
                    }
                    
                    let _ = app.emit("sandbox-approval-request", crate::sandbox::SandboxRequestEvent {
                        id: req_id.clone(),
                        tool_name: "edit_local_file".to_string(),
                        danger_level: "High".to_string(),
                        details: format!("Overwrite file: {}", path),
                    });
                    
                    match rx.await {
                        Ok(true) => {
                            match std::fs::write(path, content) {
                                Ok(_) => format!("File {} successfully written.", path),
                                Err(e) => format!("Failed to write file: {}", e),
                            }
                        },
                        Ok(false) | Err(_) => "Execution denied by user via sandbox.".to_string(),
                    }
                } else if call.function.name == "run_terminal_command" {
                    let cmd = call.function.arguments.get("command").and_then(|v| v.as_str()).unwrap_or("");
                    let cwd = call.function.arguments.get("cwd").and_then(|v| v.as_str()).unwrap_or("");
                    
                    // EMIT SANDBOX REQUEST AND AWAIT APPROVAL
                    let req_id = uuid::Uuid::new_v4().to_string();
                    let (tx, rx) = tokio::sync::oneshot::channel();
                    {
                        let state = app.state::<crate::sandbox::SandboxState>();
                        let mut map = state.pending_requests.lock().await;
                        map.insert(req_id.clone(), tx);
                    }
                    
                    let _ = app.emit("sandbox-approval-request", crate::sandbox::SandboxRequestEvent {
                        id: req_id.clone(),
                        tool_name: "run_terminal_command".to_string(),
                        danger_level: "Critical".to_string(),
                        details: format!("Run: {} (in {})", cmd, cwd),
                    });
                    
                    match rx.await {
                        Ok(true) => {
                            #[cfg(target_os = "windows")]
                            let mut command = std::process::Command::new("cmd");
                            #[cfg(target_os = "windows")]
                            command.arg("/C").arg(cmd);
                            
                            #[cfg(not(target_os = "windows"))]
                            let mut command = std::process::Command::new("sh");
                            #[cfg(not(target_os = "windows"))]
                            command.arg("-c").arg(cmd);
                            
                            if !cwd.is_empty() {
                                command.current_dir(cwd);
                            }
                            
                            match command.output() {
                                Ok(out) => {
                                    let mut res = String::new();
                                    res.push_str(&String::from_utf8_lossy(&out.stdout));
                                    res.push_str(&String::from_utf8_lossy(&out.stderr));
                                    if res.is_empty() { "Command succeeded with no output.".to_string() } else { res }
                                },
                                Err(e) => format!("Failed to run command: {}", e),
                            }
                        },
                        Ok(false) | Err(_) => "Execution denied by user via sandbox.".to_string(),
                    }
                } else if call.function.name == "send_email" {
                    let to = call.function.arguments.get("to").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let subject = call.function.arguments.get("subject").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let body = call.function.arguments.get("body").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    
                    let req_id = uuid::Uuid::new_v4().to_string();
                    let (tx, rx) = tokio::sync::oneshot::channel();
                    {
                        let state = app.state::<crate::sandbox::SandboxState>();
                        let mut map = state.pending_requests.lock().await;
                        map.insert(req_id.clone(), tx);
                    }
                    
                    let _ = app.emit("sandbox-approval-request", crate::sandbox::SandboxRequestEvent {
                        id: req_id.clone(),
                        tool_name: "send_email".to_string(),
                        danger_level: "High".to_string(),
                        details: format!("Send email to: {}\nSubject: {}", to, subject),
                    });
                    
                    match rx.await {
                        Ok(true) => {
                            let _ = app.emit("ollama-stream-chunk", &format!("\n*(Sending email to {}...)*\n", to));
                            match crate::email::send_email(app.clone(), to.clone(), subject.clone(), body.clone()).await {
                                Ok(_) => format!("Success: Email to {} with subject '{}' has been sent.", to, subject),
                                Err(e) => format!("Failed to send email: {}", e)
                            }
                        },
                        Ok(false) | Err(_) => "Execution denied by user via sandbox.".to_string(),
                    }
                } else if call.function.name == "get_calendar_events" {
                    let time_min = call.function.arguments.get("time_min").and_then(|v| v.as_str()).map(|s| s.to_string());
                    let max_results = call.function.arguments.get("max_results").and_then(|v| v.as_i64()).map(|v| v as i32);
                    match crate::calendar::get_calendar_events(app.clone(), time_min, max_results).await {
                        Ok(events) => {
                            let mut s = String::new();
                            for e in events {
                                s.push_str(&format!("ID: {}\nSummary: {}\nStart: {:?}\nEnd: {:?}\nMeet: {:?}\n\n", 
                                    e.id, 
                                    e.summary.unwrap_or_default(), 
                                    e.start.and_then(|dt| dt.date_time).unwrap_or_default(),
                                    e.end.and_then(|dt| dt.date_time).unwrap_or_default(),
                                    e.hangout_link.unwrap_or_default()
                                ));
                            }
                            if s.is_empty() { "No upcoming events found.".to_string() } else { s }
                        }
                        Err(e) => format!("Failed to get calendar events: {}", e)
                    }
                } else if call.function.name == "create_calendar_event" {
                    let summary = call.function.arguments.get("summary").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let description = call.function.arguments.get("description").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let start_time = call.function.arguments.get("start_time").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let end_time = call.function.arguments.get("end_time").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let create_meet = call.function.arguments.get("create_meet").and_then(|v| v.as_bool()).unwrap_or(false);
                    
                    let _ = app.emit("ollama-stream-chunk", &format!("\n\n*(Scheduling Calendar Event: **{}**)*\n\n", summary));
                    
                    match crate::calendar::create_calendar_event(app.clone(), summary, description, start_time, end_time, create_meet).await {
                        Ok(res) => res,
                        Err(e) => format!("Failed to create calendar event: {}", e)
                    }
                } else if call.function.name == "search_web" {
                    let query = call.function.arguments.get("query").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    
                    let req_id = uuid::Uuid::new_v4().to_string();
                    let (tx, rx) = tokio::sync::oneshot::channel();
                    {
                        let state = app.state::<crate::sandbox::SandboxState>();
                        let mut map = state.pending_requests.lock().await;
                        map.insert(req_id.clone(), tx);
                    }
                    
                    let _ = app.emit("sandbox-approval-request", crate::sandbox::SandboxRequestEvent {
                        id: req_id.clone(),
                        tool_name: "search_web".to_string(),
                        danger_level: "Medium".to_string(),
                        details: format!("Search the internet for:\n\"{}\"", query),
                    });
                    
                    match rx.await {
                        Ok(true) => {
                            let _ = app.emit("ollama-stream-chunk", &format!("\n*(Searching web for: **{}**)*\n", query));
                            match crate::search::search_web(&query).await {
                                Ok(results) => results,
                                Err(e) => format!("Failed to search web: {}", e)
                            }
                        },
                        Ok(false) | Err(_) => "Execution denied by user via sandbox. You cannot access the internet right now.".to_string(),
                    }
                } else {
                    format!("Error: Tool {} not implemented.", call.function.name)
                };

                messages.push(ChatMsg {
                    role: "tool".to_string(),
                    content: result_str.clone(),
                    tool_calls: None,
                });

                let is_error = result_str.starts_with("Failed to") || result_str.starts_with("Error:");

                if is_error {
                    // Phase 2: Agentic Tool Retries (Self-Healing)
                    let _ = app.emit("ollama-stream-chunk", "\n*(Self-Correction: Tool failed, AI is attempting a different approach...)*\n");
                } else {
                    // Do not emit the raw tool result back to the frontend chat UI!
                    // The tool result is already securely inside the `messages` array for the LLM to read and summarize.
                }
            }
            continue; // Loop back and send the results to Ollama
        } else {
            // No tools called, we are fully done
            let _ = app.emit("ollama-stream-done", &full_response);
            return Ok(full_response);
        }
    }
}

#[derive(Debug, Serialize)]
struct PullRequest {
    name: String,
    stream: bool,
}

#[derive(Debug, Deserialize, Clone, Serialize)]
pub struct PullProgress {
    status: String,
    digest: Option<String>,
    total: Option<u64>,
    completed: Option<u64>,
}

#[tauri::command]
pub async fn ollama_pull_model(
    app: AppHandle,
    ollama: State<'_, Arc<OllamaClient>>,
    model_name: String,
) -> Result<(), String> {
    use futures::StreamExt;

    let url = format!("{}/api/pull", ollama.base_url);
    let req = PullRequest {
        name: model_name.clone(),
        stream: true,
    };

    let resp = ollama
        .client
        .post(&url)
        .json(&req)
        .send()
        .await
        .map_err(|e| format!("Ollama pull request failed: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(format!("Pull failed with status {}: {}", status, err_text));
    }

    let mut stream = resp.bytes_stream();
    let mut buffer = String::new();
    let mut success = false;
    let mut last_status = String::new();

    while let Some(item) = stream.next().await {
        let bytes = item.map_err(|e| format!("Stream error: {}", e))?;
        buffer.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(idx) = buffer.find('\n') {
            let line = buffer[..idx].to_string();
            buffer = buffer[idx + 1..].to_string();
            let line = line.trim();
            if line.is_empty() {
                continue;
            }

            #[derive(Deserialize)]
            struct ErrResp {
                error: String,
            }

            if let Ok(err_resp) = serde_json::from_str::<ErrResp>(line) {
                let _ = app.emit("ollama-pull-error", err_resp.error.clone());
                return Err(err_resp.error);
            } else if let Ok(progress) = serde_json::from_str::<PullProgress>(line) {
                last_status = progress.status.clone();
                if progress.status == "success" {
                    success = true;
                }
                let _ = app.emit("ollama-pull-progress", progress.clone());
            } else {
                // If it fails to parse as PullProgress or ErrResp, we should log it but we can't easily here.
                // We'll just continue.
            }
        }
    }

    if success {
        let _ = app.emit("ollama-pull-done", model_name);
        Ok(())
    } else {
        let err_msg = format!(
            "Download stopped unexpectedly. Last status: {}",
            last_status
        );
        let _ = app.emit("ollama-pull-error", err_msg.clone());
        Err(err_msg)
    }
}
