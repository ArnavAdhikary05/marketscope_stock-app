"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Maximize2, X } from "lucide-react";
import BuddyChatInterface from "@/components/buddy/BuddyChatInterface";

export default function BuddyFloatingWidget() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Hide floating widget on the dedicated /buddy page
  if (pathname === "/buddy") return null;

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {open ? (
        <div className="w-[92vw] sm:w-[440px] h-[580px] max-h-[82vh] rounded-xl shadow-2xl border border-gray-600 bg-gray-800 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2 bg-gray-900 border-b border-gray-600">
            <span className="text-xs font-semibold text-gray-200 flex items-center gap-1.5">
              <Bot className="h-4 w-4 text-yellow-400" />
              Buddy AI Assistant
            </span>
            <div className="flex items-center gap-2">
              <Link
                href="/buddy"
                onClick={() => setOpen(false)}
                title="Open full workspace"
                className="text-gray-400 hover:text-yellow-400 p-1"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Buddy"
                className="text-gray-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 p-2">
            <BuddyChatInterface compact />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 px-4 py-3 rounded-full bg-yellow-500 hover:bg-yellow-400 text-gray-900 font-semibold shadow-xl cursor-pointer transition-transform hover:scale-105"
        >
          <Bot className="h-5 w-5" />
          <span className="text-sm">Ask Buddy</span>
        </button>
      )}
    </div>
  );
}
