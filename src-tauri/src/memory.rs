use arrow_array::{
    ArrayRef, FixedSizeListArray, Float32Array, RecordBatch, RecordBatchIterator,
    RecordBatchReader, StringArray,
};
use arrow_schema::{DataType, Field, Schema};
use lancedb::connect;
use lancedb::query::{ExecutableQuery, QueryBase};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::State;
use tokio::sync::Mutex;

use crate::ollama::OllamaClient;

/// Embedding dimension for nomic-embed-text.
const EMBEDDING_DIM: i32 = 768;

/// Wrapper for the LanceDB connection.
pub struct VectorStore {
    pub db_path: PathBuf,
    pub connection: Mutex<Option<lancedb::Connection>>,
}

/// A memory record to be stored in the vector database.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryRecord {
    pub id: String,
    pub source_type: String,
    pub content: String,
    pub embedding: Vec<f32>,
    pub created_at: String,
}

/// A search result from the vector database.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemorySearchResult {
    pub id: String,
    pub source_type: String,
    pub content: String,
    pub score: f32,
}

impl VectorStore {
    pub fn new(db_path: PathBuf) -> Self {
        VectorStore {
            db_path,
            connection: Mutex::new(None),
        }
    }

    /// Connect to the LanceDB instance and ensure the memories table exists.
    pub async fn initialize(&self) -> Result<(), String> {
        let path_str = self.db_path.to_string_lossy().to_string();
        let conn = connect(&path_str)
            .execute()
            .await
            .map_err(|e| format!("Failed to connect to LanceDB: {}", e))?;

        // Check if table exists, create if not
        let table_names = conn
            .table_names()
            .execute()
            .await
            .map_err(|e| format!("Failed to list tables: {}", e))?;

        if !table_names.contains(&"memories".to_string()) {
            // Create the table with an empty initial batch
            let schema = self.create_schema();
            let empty_batch = RecordBatch::new_empty(schema.clone());
            let batches = RecordBatchIterator::new(vec![Ok(empty_batch)], schema.clone());
            conn.create_table(
                "memories",
                Box::new(batches) as Box<dyn RecordBatchReader + Send>,
            )
            .execute()
            .await
            .map_err(|e| format!("Failed to create memories table: {}", e))?;
        }

        let mut lock = self.connection.lock().await;
        *lock = Some(conn);
        Ok(())
    }

    fn create_schema(&self) -> Arc<Schema> {
        Arc::new(Schema::new(vec![
            Field::new("id", DataType::Utf8, false),
            Field::new("source_type", DataType::Utf8, false),
            Field::new("content", DataType::Utf8, false),
            Field::new(
                "vector",
                DataType::FixedSizeList(
                    Arc::new(Field::new("item", DataType::Float32, true)),
                    EMBEDDING_DIM,
                ),
                false,
            ),
            Field::new("created_at", DataType::Utf8, false),
        ]))
    }

    /// Insert memory records into the vector store.
    pub async fn upsert(&self, records: Vec<MemoryRecord>) -> Result<(), String> {
        if records.is_empty() {
            return Ok(());
        }

        let lock = self.connection.lock().await;
        let conn = lock.as_ref().ok_or("VectorStore not initialized")?;

        let table = conn
            .open_table("memories")
            .execute()
            .await
            .map_err(|e| format!("Failed to open memories table: {}", e))?;

        // Build Arrow arrays
        let ids: Vec<&str> = records.iter().map(|r| r.id.as_str()).collect();
        let source_types: Vec<&str> = records.iter().map(|r| r.source_type.as_str()).collect();
        let contents: Vec<&str> = records.iter().map(|r| r.content.as_str()).collect();
        let created_ats: Vec<&str> = records.iter().map(|r| r.created_at.as_str()).collect();

        // Build the FixedSizeList of embeddings
        let flat_embeddings: Vec<f32> = records
            .iter()
            .flat_map(|r| {
                let mut emb = r.embedding.clone();
                emb.resize(EMBEDDING_DIM as usize, 0.0);
                emb
            })
            .collect();

        let values_array = Float32Array::from(flat_embeddings);
        let field = Arc::new(Field::new("item", DataType::Float32, true));
        let values_ref = Arc::new(values_array) as ArrayRef;
        let embedding_array = FixedSizeListArray::new(field, EMBEDDING_DIM, values_ref, None);

        let schema = self.create_schema();
        let batch = RecordBatch::try_new(
            schema.clone(),
            vec![
                Arc::new(StringArray::from(ids)) as ArrayRef,
                Arc::new(StringArray::from(source_types)) as ArrayRef,
                Arc::new(StringArray::from(contents)) as ArrayRef,
                Arc::new(embedding_array) as ArrayRef,
                Arc::new(StringArray::from(created_ats)) as ArrayRef,
            ],
        )
        .map_err(|e| format!("Failed to create RecordBatch: {}", e))?;

        let batches = RecordBatchIterator::new(vec![Ok(batch)], schema.clone());
        table
            .add(Box::new(batches) as Box<dyn RecordBatchReader + Send>)
            .execute()
            .await
            .map_err(|e| format!("Failed to insert records: {}", e))?;

        Ok(())
    }

    /// Perform a semantic search against the vector store.
    pub async fn search(
        &self,
        query_embedding: &[f32],
        limit: usize,
    ) -> Result<Vec<MemorySearchResult>, String> {
        let lock = self.connection.lock().await;
        let conn = lock.as_ref().ok_or("VectorStore not initialized")?;

        let table = conn
            .open_table("memories")
            .execute()
            .await
            .map_err(|e| format!("Failed to open memories table: {}", e))?;

        // Pad or truncate query embedding to EMBEDDING_DIM
        let mut query = query_embedding.to_vec();
        query.resize(EMBEDDING_DIM as usize, 0.0);

        let results = table
            .vector_search(query)
            .map_err(|e| format!("Vector search setup failed: {}", e))?
            .limit(limit + 20) // Fetch extra to account for filtering
            .execute()
            .await
            .map_err(|e| format!("Vector search failed: {}", e))?;

        use futures::TryStreamExt;
        let batches: Vec<RecordBatch> = results
            .try_collect()
            .await
            .map_err(|e| format!("Failed to collect search results: {}", e))?;

        let mut search_results = Vec::new();
        for batch in &batches {
            let id_col = batch
                .column_by_name("id")
                .and_then(|c| c.as_any().downcast_ref::<StringArray>());
            let source_col = batch
                .column_by_name("source_type")
                .and_then(|c| c.as_any().downcast_ref::<StringArray>());
            let content_col = batch
                .column_by_name("content")
                .and_then(|c| c.as_any().downcast_ref::<StringArray>());
            let score_col = batch
                .column_by_name("_distance")
                .and_then(|c| c.as_any().downcast_ref::<Float32Array>());

            if let (Some(id_col), Some(source_col), Some(content_col), Some(score_col)) =
                (id_col, source_col, content_col, score_col)
            {
                for i in 0..batch.num_rows() {
                    let source_type = source_col.value(i).to_string();
                    if source_type == "conversation" {
                        continue; // Exclude past chats from context
                    }
                    search_results.push(MemorySearchResult {
                        id: id_col.value(i).to_string(),
                        source_type,
                        content: content_col.value(i).to_string(),
                        score: score_col.value(i),
                    });
                }
            }
        }
        
        search_results.truncate(limit);
        Ok(search_results)
    }

    /// Delete all records with a given source ID.
    #[allow(dead_code)]
    pub async fn delete_by_source(&self, source_id: &str) -> Result<(), String> {
        let lock = self.connection.lock().await;
        let conn = lock.as_ref().ok_or("VectorStore not initialized")?;

        let table = conn
            .open_table("memories")
            .execute()
            .await
            .map_err(|e| format!("Failed to open memories table: {}", e))?;

        table
            .delete(&format!("id = '{}'", source_id))
            .await
            .map_err(|e| format!("Failed to delete records: {}", e))?;

        Ok(())
    }
}

// ── Tauri Commands ───────────────────────────────────────────────────

/// Embed all messages from a conversation into the vector store.
#[tauri::command]
pub async fn embed_conversation(
    store: State<'_, Arc<VectorStore>>,
    ollama: State<'_, Arc<OllamaClient>>,
    db: State<'_, crate::database::Database>,
    conversation_id: String,
) -> Result<usize, String> {
    let messages = db.get_conversation_messages(&conversation_id)?;
    if messages.is_empty() {
        return Ok(0);
    }

    // Combine all messages into a single text for embedding
    let combined_text: String = messages
        .iter()
        .map(|m| format!("{}: {}", m.role, m.content))
        .collect::<Vec<_>>()
        .join("\n");

    // Prefix for nomic-embed-text
    let prefixed = format!("search_document: {}", combined_text);

    let embedding = crate::ollama::generate_embedding(&ollama, &prefixed).await?;

    let record = MemoryRecord {
        id: conversation_id,
        source_type: "conversation".to_string(),
        content: combined_text,
        embedding,
        created_at: chrono::Utc::now().format("%Y-%m-%d %H:%M:%S").to_string(),
    };

    store.upsert(vec![record]).await?;
    Ok(messages.len())
}

/// Embed a raw text document (e.g. from PDF, DOCX, Images) into the vector store.
#[tauri::command]
pub async fn embed_document(
    store: State<'_, Arc<VectorStore>>,
    ollama: State<'_, Arc<OllamaClient>>,
    source_id: String,
    source_type: String,
    content: String,
) -> Result<usize, String> {
    if content.trim().is_empty() {
        return Ok(0);
    }

    // Prefix for nomic-embed-text
    let prefixed = format!("search_document: {}", content);
    let embedding = crate::ollama::generate_embedding(&ollama, &prefixed).await?;

    let record = MemoryRecord {
        id: source_id,
        source_type,
        content,
        embedding,
        created_at: chrono::Utc::now().format("%Y-%m-%d %H:%M:%S").to_string(),
    };

    store.upsert(vec![record]).await?;
    Ok(1)
}

/// Search the vector store for relevant context given a text query.
#[tauri::command]
pub async fn search_memory(
    store: State<'_, Arc<VectorStore>>,
    ollama: State<'_, Arc<OllamaClient>>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<MemorySearchResult>, String> {
    let prefixed = format!("search_query: {}", query);
    let query_embedding = crate::ollama::generate_embedding(&ollama, &prefixed).await?;
    store.search(&query_embedding, limit.unwrap_or(5)).await
}

/// Embed all emails from the SQLite store into the vector database.
/// Each email is embedded as a single record combining subject + snippet.
#[tauri::command]
pub async fn embed_emails(
    store: State<'_, Arc<VectorStore>>,
    ollama: State<'_, Arc<OllamaClient>>,
    db: State<'_, crate::database::Database>,
) -> Result<usize, String> {
    let emails = db.get_email_summaries("INBOX", 100, 0)?;
    if emails.is_empty() {
        return Ok(0);
    }

    let mut records = Vec::new();
    for email in &emails {
        let text = format!(
            "From: {}\nSubject: {}\n\n{}",
            email.from_addr, email.subject, email.snippet
        );
        let prefixed = format!("search_document: {}", text);

        match crate::ollama::generate_embedding(&ollama, &prefixed).await {
            Ok(embedding) => {
                records.push(MemoryRecord {
                    id: email.message_id.clone(),
                    source_type: "email".to_string(),
                    content: text,
                    embedding,
                    created_at: email.date.clone(),
                });
            }
            Err(e) => {
                eprintln!("Failed to embed email {}: {}", email.message_id, e);
            }
        }
    }

    let count = records.len();
    store.upsert(records).await?;
    Ok(count)
}

// ── Profile / Evolving Memory ────────────────────────────────────────

#[tauri::command]
pub fn get_profile_facts(db: tauri::State<'_, crate::database::Database>) -> Result<Vec<String>, String> {
    db.get_profile_facts()
}

#[tauri::command]
pub async fn extract_memory_from_chat(
    db: tauri::State<'_, crate::database::Database>,
    ollama: tauri::State<'_, Arc<OllamaClient>>,
    conversation_history: Vec<crate::ollama::ChatMsg>,
) -> Result<(), String> {
    use crate::ollama::{chat_completion, ChatMsg};
    
    // Only extract if there is enough history to warrant it
    if conversation_history.is_empty() {
        return Ok(());
    }

    let mut transcript = String::new();
    for msg in conversation_history {
        transcript.push_str(&format!("{}: {}\n", msg.role, msg.content));
    }

    let prompt = format!(
        "Extract any persistent, long-term facts about the user from the following chat transcript. \
        Focus ONLY on the user's personal details, preferences, names, relationships, or setup. \
        Ignore short-term tasks. \
        Return ONLY a JSON array of strings, for example: [\"User's dog is named Fido\", \"User prefers dark mode\"]. \
        If there are no facts, return []. \
        \n\nTranscript:\n{}",
        transcript
    );

    let messages = vec![ChatMsg {
        role: "user".to_string(),
        content: prompt,
        tool_calls: None,
    }];

    // Call LLM for extraction
    let response = chat_completion(&ollama, messages, "llama3.2:3b").await?;

    // Attempt to parse JSON array
    let parsed: Option<Vec<String>> = serde_json::from_str(&response).ok().or_else(|| {
        let cleaned = response.replace("```json", "").replace("```", "");
        serde_json::from_str(cleaned.trim()).ok()
    });

    if let Some(facts) = parsed {
        if !facts.is_empty() {
            db.add_profile_facts(facts)?;
        }
    }

    Ok(())
}
