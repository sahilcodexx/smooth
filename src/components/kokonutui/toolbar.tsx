"use client";

import { type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import * as React from "react";
import { cn } from "@/lib/utils";

export interface ToolbarItem {
  id: string;
  title: string;
  icon: LucideIcon;
  onClick?: () => void;
  iconClassName?: string;
  showLabelAlways?: boolean;
  customElement?: React.ReactNode;
}

interface ToolbarProps {
  items: ToolbarItem[];
  defaultSelected?: string;
  className?: string;
  activeColor?: string;
  onSelect?: (itemId: string) => void;
  toggleButton?: {
    iconOn: LucideIcon;
    iconOff: LucideIcon;
    labelOn: string;
    labelOff: string;
    isToggled: boolean;
    onToggle: () => void;
  };
}

export function Toolbar({
  items,
  defaultSelected,
  className,
  onSelect,
  toggleButton,
}: ToolbarProps) {
  const [selected, setSelected] = React.useState<string | null>(
    defaultSelected ?? null,
  );

  const handleItemClick = (item: ToolbarItem) => {
    setSelected(selected === item.id ? null : item.id);
    item.onClick?.();
    onSelect?.(item.id);
  };

  return (
    <div
      className={cn(
        "relative flex items-center gap-1 p-1.5",
        "bg-[#111113]/95 border border-zinc-800/90 shadow-xl backdrop-blur-md",
        "rounded-full",
        className,
      )}
    >
      {items.map((item) => {
        if (item.customElement) {
          return <div key={item.id}>{item.customElement}</div>;
        }

        const isActive = selected === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={item.title}
            aria-label={item.title}
            onClick={() => handleItemClick(item)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-full cursor-pointer outline-none select-none border-0 transition-colors duration-150",
              item.showLabelAlways ? "px-3 py-2" : "p-2",
              isActive
                ? "bg-zinc-800 text-zinc-100"
                : "bg-transparent text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100",
            )}
          >
            <item.icon
              className={cn("size-4 shrink-0", item.iconClassName)}
            />
            {item.showLabelAlways && (
              <span className="whitespace-nowrap font-medium text-xs">
                {item.title}
              </span>
            )}
          </button>
        );
      })}

      {toggleButton && (
        <>
          <div className="w-px h-4 bg-zinc-800 mx-1 shrink-0" />
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={toggleButton.onToggle}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-full cursor-pointer outline-none select-none border-0 bg-transparent text-zinc-300 hover:bg-zinc-800/70 hover:text-zinc-100 transition-colors duration-150"
            title={`Switch to ${toggleButton.isToggled ? "Dark" : "Light"} mode`}
          >
            {toggleButton.isToggled ? (
              <toggleButton.iconOn className="size-4 shrink-0" />
            ) : (
              <toggleButton.iconOff className="size-4 shrink-0" />
            )}
            <span className="font-medium text-xs whitespace-nowrap">
              {toggleButton.isToggled
                ? toggleButton.labelOn
                : toggleButton.labelOff}
            </span>
          </motion.button>
        </>
      )}
    </div>
  );
}

export default Toolbar;
