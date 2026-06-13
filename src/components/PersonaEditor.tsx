import { useState, useEffect } from "react";
import { getPersona, updatePersona, type Persona } from "../services/persona";

export function PersonaEditor() {
  const [persona, setPersona] = useState<Persona>({
    name: "",
    tone: "",
    rules: [],
    context: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newRule, setNewRule] = useState("");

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
    return <div className="font-mono text-[10px] text-charcoal/50">Loading...</div>;
  }

  return (
    <div className="space-y-5">
      <div>
        <label className="block font-mono text-[10px] uppercase tracking-wider text-charcoal/70 dark:text-cream/70 mb-1.5">
          Name
        </label>
        <input
          type="text"
          value={persona.name}
          onChange={(e) => setPersona({ ...persona, name: e.target.value })}
          onBlur={() => handleSave()}
          className="w-full bg-transparent border-b border-charcoal/20 dark:border-cream/20 font-serif text-sm focus:outline-none focus:border-accent py-1 transition-colors"
          placeholder="e.g. John Doe"
        />
      </div>

      <div>
        <label className="block font-mono text-[10px] uppercase tracking-wider text-charcoal/70 dark:text-cream/70 mb-1.5">
          Communication Tone
        </label>
        <input
          type="text"
          value={persona.tone}
          onChange={(e) => setPersona({ ...persona, tone: e.target.value })}
          onBlur={() => handleSave()}
          className="w-full bg-transparent border-b border-charcoal/20 dark:border-cream/20 font-serif text-sm focus:outline-none focus:border-accent py-1 transition-colors"
          placeholder="e.g. Professional but warm"
        />
      </div>

      <div>
        <label className="block font-mono text-[10px] uppercase tracking-wider text-charcoal/70 dark:text-cream/70 mb-1.5">
          Background Context
        </label>
        <textarea
          value={persona.context}
          onChange={(e) => setPersona({ ...persona, context: e.target.value })}
          onBlur={() => handleSave()}
          className="w-full bg-charcoal/3 dark:bg-cream/3 border border-charcoal/10 dark:border-cream/10 font-serif text-sm p-3 h-20 resize-none focus:outline-none focus:border-accent transition-colors"
          placeholder="What do you do? What context should the AI always have?"
        />
      </div>

      <div>
        <label className="block font-mono text-[10px] uppercase tracking-wider text-charcoal/70 dark:text-cream/70 mb-2">
          Specific Rules
        </label>
        <div className="space-y-2 mb-3">
          {persona.rules.map((rule, idx) => (
            <div key={idx} className="flex items-start justify-between gap-3 group">
              <span className="font-serif text-sm text-charcoal/80 dark:text-cream/80">- {rule}</span>
              <button
                onClick={() => removeRule(idx)}
                className="font-mono text-[10px] text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
              >
                X
              </button>
            </div>
          ))}
        </div>
        
        <div className="flex gap-2">
          <input
            type="text"
            value={newRule}
            onChange={(e) => setNewRule(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addRule()}
            className="flex-1 bg-transparent border-b border-charcoal/20 dark:border-cream/20 font-serif text-sm focus:outline-none focus:border-accent py-1 transition-colors"
            placeholder="Add a new rule..."
          />
          <button
            onClick={addRule}
            disabled={!newRule.trim() || saving}
            className="font-mono text-[10px] uppercase tracking-wider border border-charcoal/20 dark:border-cream/20 px-3 py-1 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </div>
      
      {saving && (
        <div className="font-mono text-[10px] text-accent text-right">Saving...</div>
      )}
    </div>
  );
}
