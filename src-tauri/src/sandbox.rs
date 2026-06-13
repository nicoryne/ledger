use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{Mutex, oneshot};
use serde::Serialize;

#[derive(Default)]
pub struct SandboxState {
    pub pending_requests: Arc<Mutex<HashMap<String, oneshot::Sender<bool>>>>,
}

#[derive(Serialize, Clone)]
pub struct SandboxRequestEvent {
    pub id: String,
    pub tool_name: String,
    pub danger_level: String,
    pub details: String,
}

#[tauri::command]
pub async fn approve_sandbox(
    state: tauri::State<'_, SandboxState>,
    id: String,
    approved: bool,
) -> Result<(), String> {
    let mut map = state.pending_requests.lock().await;
    if let Some(tx) = map.remove(&id) {
        let _ = tx.send(approved);
    }
    Ok(())
}
