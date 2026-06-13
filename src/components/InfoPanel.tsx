import { useState, useEffect } from "react";

interface InfoPanelProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: "faq" | "legal";
}

export function InfoPanel({ isOpen, onClose, defaultTab = "faq" }: InfoPanelProps) {
  const [activeTab, setActiveTab] = useState<"faq" | "legal">(defaultTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(defaultTab);
    }
  }, [isOpen, defaultTab]);

  if (!isOpen) return null;

  return (
    <>
      <div 
        className="fixed inset-0 bg-charcoal/20 dark:bg-charcoal/80 z-40 transition-opacity backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="fixed right-0 top-0 bottom-0 w-[600px] bg-cream dark:bg-charcoal-deep shadow-2xl z-50 flex flex-col transform transition-transform duration-300 ease-out translate-x-0 border-l border-charcoal/10 dark:border-cream/10">
        
        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-light">
          <div className="flex space-x-6">
            <button
              onClick={() => setActiveTab("faq")}
              className={`font-mono text-xs tracking-widest uppercase transition-colors ${
                activeTab === "faq" 
                  ? "text-accent border-b-2 border-accent pb-1" 
                  : "text-charcoal/50 dark:text-cream/50 hover:text-charcoal dark:hover:text-cream"
              }`}
            >
              FAQ
            </button>
            <button
              onClick={() => setActiveTab("legal")}
              className={`font-mono text-xs tracking-widest uppercase transition-colors ${
                activeTab === "legal" 
                  ? "text-accent border-b-2 border-accent pb-1" 
                  : "text-charcoal/50 dark:text-cream/50 hover:text-charcoal dark:hover:text-cream"
              }`}
            >
              Terms of Service
            </button>
          </div>
          <button 
            onClick={onClose}
            className="text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors font-mono text-xl"
            aria-label="Close"
          >
            X
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-10 custom-scrollbar">
          
          {activeTab === "faq" && (
            <div className="space-y-12 animate-fade-in">
              <header className="mb-8">
                <h2 className="font-serif text-3xl text-charcoal dark:text-cream mb-3">Frequently Asked Questions</h2>
                <p className="font-mono text-[10px] uppercase tracking-widest text-charcoal/50 dark:text-cream/50">
                  Understanding your Local AI & Autonomous Agents
                </p>
              </header>

              <div className="space-y-8">
                <FaqItem 
                  question="How does this differ from using ChatGPT or Claude?"
                  answer="Unlike cloud-based services, this application runs entirely locally on your own machine. Your prompts, files, emails, and database records are never sent to external servers unless you explicitly configure an external API. This guarantees absolute data privacy and allows the AI to interact with your local filesystem securely."
                />

                <FaqItem 
                  question="What are 'Swarm Agents' and how do they work?"
                  answer="Swarm Agents are autonomous background workers. Once deployed (e.g., via a `/bg` command), they can continuously monitor directories, parse incoming emails, or search the web indefinitely. They operate independently of your main chat window, utilizing 'Machine-Speed' processing to handle complex multi-step workflows while you focus on other tasks."
                />

                <FaqItem 
                  question="Is my data safe and private?"
                  answer="Yes. Privacy is a core design principle. Because the language model (e.g., Ollama/Qwen) and the Vector Database (LanceDB) are hosted locally on your device, there is zero data exfiltration. Your local files and emails are indexed and analyzed entirely within your own hardware. We do not use your data to train public models."
                />

                <FaqItem 
                  question="Can the AI modify my local files or send emails?"
                  answer="Yes, but only with your explicit permission. The application implements a Sandbox Approval mechanism. Any 'high-risk' action—such as executing terminal commands, writing over files, or sending outgoing emails—will trigger a Sandbox Request requiring your manual 'Allow' or 'Deny' decision before the agent can proceed."
                />

                <FaqItem 
                  question="What happens if the AI hallucinates or makes a mistake?"
                  answer="All language models are prone to 'hallucinations' (fabricating information). We mitigate this via our local Retrieval-Augmented Generation (RAG) which strictly grounds the AI in your own indexed files and emails. However, you are always responsible for verifying outputs before using them in a professional capacity."
                />
              </div>
            </div>
          )}

          {activeTab === "legal" && (
            <div className="space-y-8 animate-fade-in">
              <header className="mb-8 border-b border-charcoal/10 dark:border-cream/10 pb-6">
                <h2 className="font-serif text-3xl text-charcoal dark:text-cream mb-3">Terms of Service & Liability</h2>
                <p className="font-mono text-[10px] uppercase tracking-widest text-charcoal/50 dark:text-cream/50">
                  Agentic Execution & Software Usage
                </p>
              </header>

              <div className="prose prose-sm dark:prose-invert font-serif text-charcoal/80 dark:text-cream/80 max-w-none">
                <h3 className="font-mono text-[10px] uppercase tracking-widest text-accent mb-2">1. Acceptance of Terms</h3>
                <p className="mb-6">
                  By utilizing this application, including the deployment of Autonomous Swarm Agents and Local Large Language Models (LLMs), you agree to these Terms of Service. If you do not agree, do not utilize the agentic features.
                </p>

                <h3 className="font-mono text-[10px] uppercase tracking-widest text-accent mb-2">2. Agentic Execution Risks & Disclaimers</h3>
                <p className="mb-6">
                  This software provides tools for autonomous multi-step execution. You acknowledge that AI agents may act unpredictably. The developer explicitly disclaims any liability for autonomous actions, including but not limited to: incorrect tool calls, unintended data modification, or unauthorized email dispatch. The software is provided "AS IS" and "AS AVAILABLE".
                </p>

                <h3 className="font-mono text-[10px] uppercase tracking-widest text-accent mb-2">3. Hallucinations & Professional Advice</h3>
                <p className="mb-6">
                  Outputs generated by the AI may be inaccurate, biased, or entirely fabricated. You agree that outputs do not constitute professional, legal, financial, or medical advice. A "Human-in-the-Loop" (HITL) verification is strictly recommended for all critical tasks.
                </p>

                <h3 className="font-mono text-[10px] uppercase tracking-widest text-accent mb-2">4. User Responsibility & Sandbox Approvals</h3>
                <p className="mb-6">
                  You are solely responsible for all actions taken by the AI on your behalf. While the application provides a "Sandbox Approval" mechanism to halt destructive actions, bypassing or approving actions without review transfers all liability to you.
                </p>

                <h3 className="font-mono text-[10px] uppercase tracking-widest text-accent mb-2">5. Privacy & Data Governance</h3>
                <p className="mb-6">
                  The application operates locally to ensure data privacy. However, if you configure the software to utilize external third-party APIs (e.g., OpenAI, Google Drive), you are subject to their respective privacy policies. You are responsible for ensuring that indexing local databases complies with your organization's data governance standards.
                </p>

                <h3 className="font-mono text-[10px] uppercase tracking-widest text-accent mb-2">6. Limitation of Liability</h3>
                <p className="mb-6">
                  To the maximum extent permitted by law, the developer shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including loss of profits, data, or goodwill, arising from your use of the autonomous agents or local AI features.
                </p>
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  );
}

function FaqItem({ question, answer }: { question: string, answer: string }) {
  return (
    <div className="border border-charcoal/10 dark:border-cream/10 p-6 bg-charcoal/3 dark:bg-cream/3 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors group">
      <h3 className="font-serif text-lg text-charcoal dark:text-cream mb-3 group-hover:text-accent transition-colors">
        {question}
      </h3>
      <p className="font-serif text-sm text-charcoal/70 dark:text-cream/70 leading-relaxed">
        {answer}
      </p>
    </div>
  );
}
