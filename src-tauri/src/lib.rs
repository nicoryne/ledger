mod conversations;
mod credentials;
mod database;
mod email;
mod files;
mod memory;
mod ollama;
mod persona;
mod oauth;
mod gdrive;
mod radar;
mod indexer;
mod agent;
mod sandbox;
mod calendar;
mod search;
mod tagger;

use std::sync::Arc;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Load .env file if it exists
    dotenvy::dotenv().ok();

    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // Initialize SQLite database
            let db = database::init_database(app).expect("Failed to initialize database");
            app.manage(db);

            // Spawn Ollama sidecar
            use tauri_plugin_shell::ShellExt;
            match app.shell().sidecar("ollama") {
                Ok(command) => match command.args(["serve"]).spawn() {
                    Ok((mut rx, _child)) => {
                        tauri::async_runtime::spawn(async move {
                            while let Some(_) = rx.recv().await {}
                        });
                    }
                    Err(e) => eprintln!("Failed to spawn Ollama sidecar: {}", e),
                },
                Err(e) => eprintln!("Sidecar command not found: {}", e),
            }

            // Initialize Ollama HTTP client
            let ollama_client = Arc::new(ollama::OllamaClient::new());
            app.manage(ollama_client);

            // Initialize persona store
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to get app data dir");
            let persona_store = persona::PersonaStore::new(&app_data_dir);
            app.manage(persona_store);

            // Initialize LanceDB vector store (async)
            let lance_path = app_data_dir.join("vector_store");
            let vector_store = Arc::new(memory::VectorStore::new(lance_path));
            let store_clone = vector_store.clone();
            app.manage(vector_store);

            // Initialize LanceDB in a background task
            tauri::async_runtime::spawn(async move {
                if let Err(e) = store_clone.initialize().await {
                    eprintln!("Warning: Failed to initialize vector store: {}", e);
                    // Non-fatal — app works without vector store
                }
            });

            // Start background Radar Agent
            radar::start_radar_agent(app.handle().clone());

            Ok(())
        })
        .manage(sandbox::SandboxState::default())
        .invoke_handler(tauri::generate_handler![
            // Credential management
            credentials::save_credentials,
            credentials::get_credentials,
            credentials::get_credential_status,
            credentials::delete_credentials,
            // Email operations
            email::poll_emails,
            email::get_emails,
            email::get_email_by_id,
            email::search_emails,
            email::get_email_count,
            email::send_email,
            // File operations
            files::read_csv,
            files::write_csv,
            files::read_xlsx,
            files::write_xlsx,
            files::list_files,
            // Conversation management
            conversations::create_conversation,
            conversations::list_conversations,
            conversations::get_conversation_messages,
            conversations::save_message,
            conversations::rename_conversation,
            conversations::delete_conversation,
            conversations::get_conversation_count,
            conversations::get_conversation_core_memory,
            conversations::update_conversation_core_memory,
            // Ollama AI
            ollama::check_ollama,
            ollama::ollama_chat,
            ollama::ollama_embed,
            ollama::ollama_chat_stream,
            ollama::ollama_pull_model,
            // Memory / Vector search
            memory::embed_conversation,
            memory::search_memory,
            memory::get_profile_facts,
            memory::extract_memory_from_chat,
            memory::embed_emails,
            memory::embed_document,
            // Persona
            persona::get_persona,
            persona::update_persona,
            persona::extract_persona,
            // OAuth
            oauth::start_oauth_flow,
            // Google Drive
            gdrive::list_gdrive_files,
            gdrive::download_gdrive_file,
            // Workspace Indexer
            database::list_indexed_directories,
            database::remove_indexed_directory,
            indexer::index_local_directory,
            // Autonomous Agents
            agent::spawn_background_agent,
            // Sandbox
            sandbox::approve_sandbox,
            // Calendar
            calendar::get_calendar_events,
            calendar::create_calendar_event,
            // Tagger
            tagger::auto_tag_content,
            // System
            ollama::get_system_memory,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
