import React from "react";
import { motion, AnimatePresence } from "motion/react";

export interface TopProgressBarProps {
  isLoading: boolean;
}

export const TopProgressBar: React.FC<TopProgressBarProps> = ({ isLoading }) => {
  return (
    <AnimatePresence>
      {isLoading && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="absolute top-0 left-0 right-0 z-40 h-[2px] bg-white/[0.06] overflow-hidden"
        >
          <motion.div
            className="h-full w-1/3 bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#38bdf8] rounded-full"
            animate={{ left: ["-35%", "100%"] }}
            transition={{
              repeat: Infinity,
              duration: 1.15,
              ease: "easeInOut",
            }}
            style={{ position: "absolute" }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
