import { useState, useEffect } from "react";
import { getPersona, updatePersona, type Persona } from "../services/persona";
import { invoke } from "@tauri-apps/api/core";
import { FeatureHelpModal } from "./FeatureHelpModal";

export function PersonaStudio() {
  const [persona, setPersona] = useState<Persona>({
    name: "",
    tone: "",
    rules: [],
    context: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [newRule, setNewRule] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);

  const load = async () => {
    try {
      const p = await getPersona();
      setPersona(p);
    } catch (e) {
      console.error("Failed to load persona", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (p: Persona = persona) => {
    setSaving(true);
    try {
      await updatePersona(p);
      setPersona(p);
    } catch (e) {
      console.error("Failed to save persona", e);
    } finally {
      setSaving(false);
    }
  };

  const handleAutoExtract = async () => {
    setExtracting(true);
    try {
      const modelName = localStorage.getItem("selected_chat_model") || "qwen2.5-coder:7b";
      await invoke("extract_persona", { modelName });
      await load(); // reload persona from backend after extraction
    } catch (e) {
      console.error("Failed to extract persona", e);
    } finally {
      setExtracting(false);
    }
  };

  const addRule = () => {
    if (!newRule.trim()) return;
    const p = { ...persona, rules: [...persona.rules, newRule.trim()] };
    setNewRule("");
    handleSave(p);
  };

  const removeRule = (index: number) => {
    const p = { ...persona, rules: persona.rules.filter((_, i) => i !== index) };
    handleSave(p);
  };

  if (loading) {
    return <div className="flex-1 flex items-center justify-center font-mono text-[10px] uppercase text-charcoal/50 dark:text-cream/50">Loading Digital Twin...</div>;
  }

  return (
    <div className="flex-1 flex h-full bg-cream dark:bg-charcoal">
      {/* Left Column: Visual AI Rep / Studio Profile */}
      <div className="w-[380px] flex-shrink-0 border-r border-charcoal/10 dark:border-cream/10 p-10 flex flex-col items-center justify-center bg-cream-dark dark:bg-charcoal-light">
        
        {/* The "Avatar" */}
        <div className="relative mb-8 group">
           <div className={`w-40 h-40 rounded-full border flex items-center justify-center transition-all duration-[2s] ${extracting ? 'animate-spin border-accent border-dashed border-2' : 'border-charcoal/20 dark:border-cream/20'}`}>
              <div className={`w-32 h-32 rounded-full flex items-center justify-center transition-colors duration-[1s] ${extracting ? 'bg-accent/10' : 'bg-charcoal/5 dark:bg-cream/5'}`}>
                 <span className={`text-5xl transition-colors duration-1000 ${extracting ? 'text-accent' : 'text-charcoal dark:text-cream'}`}>⎔</span>
              </div>
           </div>
        </div>

        <h2 className="font-serif text-3xl text-charcoal dark:text-cream tracking-wide mb-2 text-center">
          {persona.name || "Digital Twin"}
        </h2>
        <p className="font-mono text-[10px] tracking-[0.3em] uppercase text-accent mb-12">
          Status: {extracting ? "Synchronizing..." : "Online"}
        </p>

        <button 
          onClick={handleAutoExtract}
          disabled={extracting}
          className="w-full font-mono text-[10px] tracking-[0.2em] uppercase border border-accent text-accent px-4 py-4 hover:bg-accent hover:text-cream transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
           {extracting ? "Analyzing Workspace..." : "Analyze My Writing Style"}
        </button>
        <p className="font-mono text-[10px] text-charcoal/50 dark:text-cream/50 text-center mt-4 leading-relaxed px-2">
          Securely reads your recent Sent emails and Chats to perfectly align the Twin's behavioral rules with your own.
        </p>

      </div>

      {/* Right Column: Configuration Modules */}
      <div className="flex-1 overflow-y-auto p-12 custom-scrollbar">
         
         <div className="max-w-3xl mx-auto space-y-12">
            
            <header className="border-b border-charcoal/10 dark:border-cream/10 pb-6 flex justify-between items-end">
               <div>
                 <h1 className="font-mono text-xs tracking-[0.3em] uppercase text-charcoal/40 dark:text-cream/40 mb-3 flex items-center gap-3">
                   Persona Studio
                   <button onClick={() => setHelpOpen(true)} className="w-5 h-5 flex items-center justify-center rounded-full border border-charcoal/20 dark:border-cream/20 hover:text-accent hover:border-accent transition-colors" title="How to use Persona Studio">?</button>
                 </h1>
                 <p className="font-serif text-4xl text-charcoal dark:text-cream">Twin Configuration</p>
               </div>
               <div className="h-6 flex items-center">
                 {saving && <span className="font-mono text-[10px] tracking-widest uppercase text-accent animate-pulse">Syncing to core...</span>}
               </div>
            </header>

            {/* Modules */}
            <div className="grid grid-cols-2 gap-10">
               
               {/* Identity Module */}
               <div className="space-y-4">
                 <label className="block font-mono text-[10px] uppercase tracking-[0.2em] text-charcoal/60 dark:text-cream/60">
                   Identity Alias
                 </label>
                 <input
                   type="text"
                   value={persona.name}
                   onChange={(e) => setPersona({ ...persona, name: e.target.value })}
                   onBlur={() => handleSave()}
                   className="w-full bg-transparent border-b border-charcoal/20 dark:border-cream/20 font-serif text-xl focus:outline-none focus:border-accent py-2 transition-colors"
                   placeholder="Enter name..."
                 />
               </div>

               {/* Tone Module */}
               <div className="space-y-4">
                 <label className="block font-mono text-[10px] uppercase tracking-[0.2em] text-charcoal/60 dark:text-cream/60">
                   Voice & Tone Profile
                 </label>
                 <input
                   type="text"
                   value={persona.tone}
                   onChange={(e) => setPersona({ ...persona, tone: e.target.value })}
                   onBlur={() => handleSave()}
                   className="w-full bg-transparent border-b border-charcoal/20 dark:border-cream/20 font-serif text-xl focus:outline-none focus:border-accent py-2 transition-colors"
                   placeholder="e.g. Professional but warm"
                 />
               </div>
               
               {/* Context Module (Full width) */}
               <div className="col-span-2 space-y-4">
                 <label className="block font-mono text-[10px] uppercase tracking-[0.2em] text-charcoal/60 dark:text-cream/60">
                   Background Context
                 </label>
                 <textarea
                   value={persona.context}
                   onChange={(e) => setPersona({ ...persona, context: e.target.value })}
                   onBlur={() => handleSave()}
                   className="w-full bg-charcoal/3 dark:bg-cream/3 border border-charcoal/10 dark:border-cream/10 font-serif text-base p-5 h-32 resize-none focus:outline-none focus:border-accent transition-colors leading-relaxed"
                   placeholder="What do you do? What implicit knowledge should the AI hold?"
                 />
               </div>

               {/* Rules Module (Full width) */}
               <div className="col-span-2 space-y-5">
                 <label className="block font-mono text-[10px] uppercase tracking-[0.2em] text-charcoal/60 dark:text-cream/60">
                   Strict Behavioral Rules
                 </label>
                 
                 <div className="bg-charcoal/3 dark:bg-cream/3 border border-charcoal/10 dark:border-cream/10 p-8 space-y-4 shadow-inner">
                   {persona.rules.map((rule, idx) => (
                     <div key={idx} className="flex items-start justify-between gap-4 group">
                       <span className="font-serif text-base text-charcoal/90 dark:text-cream/90 leading-relaxed">• {rule}</span>
                       <button
                         onClick={() => removeRule(idx)}
                         className="font-mono text-[10px] text-red-500 opacity-0 group-hover:opacity-100 transition-opacity mt-1 cursor-pointer hover:text-red-600 tracking-wider flex-shrink-0"
                       >
                         X REMOVE
                       </button>
                     </div>
                   ))}
                   {persona.rules.length === 0 && (
                     <p className="font-mono text-xs text-charcoal/40 dark:text-cream/40 italic">No rules defined.</p>
                   )}
                 </div>

                 <div className="flex gap-4">
                   <input
                     type="text"
                     value={newRule}
                     onChange={(e) => setNewRule(e.target.value)}
                     onKeyDown={(e) => e.key === "Enter" && addRule()}
                     className="flex-1 bg-transparent border-b border-charcoal/20 dark:border-cream/20 font-serif text-lg focus:outline-none focus:border-accent py-3 transition-colors"
                     placeholder="Add a new behavioral rule..."
                   />
                   <button
                     onClick={addRule}
                     disabled={!newRule.trim() || saving}
                     className="font-mono text-[10px] uppercase tracking-widest border border-charcoal/20 dark:border-cream/20 px-8 py-3 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors disabled:opacity-50 cursor-pointer"
                   >
                     Inject Rule
                   </button>
                 </div>

               </div>
               
            </div>

         </div>

      </div>

      <FeatureHelpModal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Persona Studio Guide"
        description="The Persona Studio is where you define the digital twin's identity, knowledge, and behavioral rules. These settings dictate how the AI drafts emails and chats with you."
        tips={[
          { icon: "◈", title: "Analyze My Writing Style", desc: "Click the analyze button on the left to securely scan your recent Sent emails and Chats. The local AI will automatically extract your tone and strict behavioral rules to mimic you perfectly." },
          { icon: "[EDIT]", title: "Identity & Tone", desc: "Manually define who the AI is pretending to be and the exact emotional tone it should adopt in responses." },
          { icon: "§", title: "Strict Behavioral Rules", desc: "Inject specific formatting or behavioral constraints (e.g., 'Never use emojis', 'Keep responses under 2 sentences'). The AI will heavily prioritize these rules." }
        ]}
      />
    </div>
  );
}
