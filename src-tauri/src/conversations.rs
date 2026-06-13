use crate::database::{ConversationSummary, Database, MessageRecord};
use tauri::State;

/// Create a new conversation.
#[tauri::command]
pub fn create_conversation(
    db: State<'_, Database>,
    id: String,
    title: String,
) -> Result<(), String> {
    db.create_conversation(&id, &title)
}

/// List conversations with message counts, ordered by most recently updated.
#[tauri::command]
pub fn list_conversations(
    db: State<'_, Database>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Vec<ConversationSummary>, String> {
    db.list_conversations(limit.unwrap_or(100), offset.unwrap_or(0))
}

/// Get all messages for a conversation.
#[tauri::command]
pub fn get_conversation_messages(
    db: State<'_, Database>,
    conversation_id: String,
) -> Result<Vec<MessageRecord>, String> {
    db.get_conversation_messages(&conversation_id)
}

/// Save a single message to a conversation.
#[tauri::command]
pub fn save_message(
    db: State<'_, Database>,
    id: String,
    conversation_id: String,
    role: String,
    content: String,
    timestamp: String,
) -> Result<(), String> {
    db.insert_message(&id, &conversation_id, &role, &content, &timestamp)
}

/// Rename a conversation.
#[tauri::command]
pub fn rename_conversation(
    db: State<'_, Database>,
    id: String,
    title: String,
) -> Result<(), String> {
    db.rename_conversation(&id, &title)
}

/// Delete a conversation and all its messages.
#[tauri::command]
pub fn delete_conversation(db: State<'_, Database>, id: String) -> Result<(), String> {
    db.delete_conversation(&id)
}

/// Get total conversation count.
#[tauri::command]
pub fn get_conversation_count(db: State<'_, Database>) -> Result<i64, String> {
    db.get_conversation_count()
}

#[tauri::command]
pub fn get_conversation_core_memory(db: State<'_, Database>, id: String) -> Result<String, String> {
    db.get_conversation_core_memory(&id)
}

#[tauri::command]
pub fn update_conversation_core_memory(db: State<'_, Database>, id: String, memory: String) -> Result<(), String> {
    db.update_conversation_core_memory(&id, &memory)
}
