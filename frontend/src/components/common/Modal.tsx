import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'lg'
}) => {
  const maxWidthClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
  }[maxWidth];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4">
          {/* Backdrop */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/70 dark:bg-black/70 backdrop-blur-sm"
          />

          {/* Dialog — double-bezel shell */}
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 8 }}
            transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
            className={`relative w-full ${maxWidthClass} z-10`}
          >
            {/* Outer shell */}
            <div className="card-premium">
              <div className="card-premium-inner !p-0 flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden">
                {/* Modal Header */}
                <div className="flex shrink-0 items-center justify-between px-4 py-2 sm:px-6 border-b border-slate-100 dark:border-white/[0.06]">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-heading tracking-tight">{title}</h3>
                  <button
                    type="button"
                    aria-label="Close dialog"
                    onClick={onClose}
                    className="grid size-11 place-items-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-all duration-300 ease-premium"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Modal Body */}
                <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">{children}</div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
