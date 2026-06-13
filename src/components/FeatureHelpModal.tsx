import { useEffect } from "react";

interface FeatureHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description: string;
  tips: { icon?: string; title: string; desc: string }[];
}

export function FeatureHelpModal({ isOpen, onClose, title, description, tips }: FeatureHelpModalProps) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      window.addEventListener("keydown", handleEsc);
    }
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-charcoal/40 dark:bg-charcoal/90 z-50 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div 
          className="bg-cream dark:bg-charcoal-deep border border-charcoal/20 dark:border-cream/20 shadow-2xl max-w-2xl w-full pointer-events-auto transform transition-all animate-fade-in"
          onClick={e => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-light">
            <h2 className="font-serif text-xl tracking-wide text-charcoal dark:text-cream flex items-center gap-2">
              <span className="text-accent opacity-80">?</span> {title}
            </h2>
            <button 
              onClick={onClose}
              className="text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors font-mono text-lg"
            >
              X
            </button>
          </div>

          {/* Content */}
          <div className="p-8">
            <p className="font-serif text-charcoal/70 dark:text-cream/70 leading-relaxed mb-8">
              {description}
            </p>

            <div className="space-y-6">
              {tips.map((tip, idx) => (
                <div key={idx} className="flex gap-4 group">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-charcoal/5 dark:bg-cream/5 border border-charcoal/10 dark:border-cream/10 flex items-center justify-center text-accent group-hover:bg-accent/10 transition-colors">
                    {tip.icon || "•"}
                  </div>
                  <div>
                    <h4 className="font-mono text-xs tracking-wider uppercase text-charcoal dark:text-cream mb-1">
                      {tip.title}
                    </h4>
                    <p className="font-serif text-sm text-charcoal/60 dark:text-cream/60 leading-relaxed">
                      {tip.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          
          {/* Footer */}
          <div className="px-6 py-4 border-t border-charcoal/10 dark:border-cream/10 bg-charcoal/3 dark:bg-cream/3 flex justify-end">
             <button 
                onClick={onClose}
                className="font-mono text-[10px] tracking-widest uppercase border border-charcoal/20 dark:border-cream/20 px-6 py-2 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors"
             >
               Understood
             </button>
          </div>
        </div>
      </div>
    </>
  );
}
