import React from 'react';
import { cn } from '@/lib/utils';

const Logo = ({ className, textClassName, showText = true, size = "default" }) => {
  const iconSizes = {
    sm: "h-8 w-8",
    default: "h-10 w-10",
    lg: "h-14 w-14",
    xl: "h-[5.5rem] w-[5.5rem]"
  };
  const wordmarkSizes = {
    sm: "text-lg",
    default: "text-xl",
    lg: "text-2xl",
    xl: "text-4xl"
  };

  return (
    <div className={cn("famo-logo flex items-center gap-2.5 select-none", className)}>
      <img
        src="/branding/famo-mark-approved-transparent.png"
        alt="Famo"
        className={cn(
          "famo-logo__mark shrink-0 object-contain transition-transform hover:scale-[1.03]",
          iconSizes[size] || iconSizes.default
        )}
      />
      {showText && <span className={cn('famo-logo__wordmark font-extrabold tracking-[0.12em]', wordmarkSizes[size] || wordmarkSizes.default, textClassName)}>FAMO</span>}
    </div>
  );
};

export default Logo;
