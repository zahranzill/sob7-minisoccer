import Image from 'next/image';
import { cn } from 'cn';

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <div className={className}>
      <div className="inline-flex items-center gap-2.5">
        <Image
          src="/images/sob7-brand-icon.png"
          alt="Logo SOB.7 Mini Soccer"
          width={48}
          height={40}
          className={cn(
            'h-8 w-auto shrink-0 object-contain transition-transform duration-200 group-hover:scale-105 sm:h-9',
            inverted && 'brightness-0 invert',
          )}
          priority
        />
        <div className="flex flex-col justify-center">
          <span
            className={cn(
              'font-display text-[20px] font-black leading-none tracking-tight sm:text-[23px]',
              inverted
                ? 'text-white'
                : 'bg-gradient-to-r from-[#091d5e] via-[#1739a6] to-[#2563eb] bg-clip-text text-transparent dark:from-white dark:via-sky-200 dark:to-blue-400',
            )}
          >
            SOB.7
          </span>
          <span
            className={cn(
              'mt-0.5 text-[9.5px] font-extrabold uppercase leading-none tracking-[0.14em] sm:text-[10.5px]',
              inverted ? 'text-sky-300' : 'text-blue-600 dark:text-sky-300',
            )}
          >
            Mini Soccer
          </span>
        </div>
      </div>
    </div>
  );
}
