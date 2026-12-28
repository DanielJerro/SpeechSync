"use client";

import React from "react";
import { motion } from "framer-motion";

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
}

export function GlassCard({ children, className = "", hover = false }: GlassCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`glass-card rounded-2xl p-5 ${
        hover ? "transition-transform duration-200 hover:-translate-y-0.5 hover:border-indigo-500/30" : ""
      } ${className}`}
    >
      {children}
    </motion.div>
  );
}
