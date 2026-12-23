import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * Material 3 Expressive buttons: full pills, bold labels, tonal state layers and a springy press.
 * Variants keep the legacy names so existing call sites keep their semantics.
 */
const buttonVariants = cva(
  "tap inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/35 disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-on-primary shadow-[0_2px_0_rgba(62,31,14,0.14)] hover:bg-primary/90 active:shadow-none",
        destructive:
          "bg-error text-on-error shadow-[0_2px_0_rgba(62,31,14,0.14)] hover:bg-error/90 active:shadow-none",
        outline:
          "border border-outline bg-transparent text-primary hover:bg-primary/8 active:bg-primary/12",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 active:bg-secondary/70",
        ghost:
          "border border-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface active:bg-surface-container-highest",
      },
      size: {
        default: "min-h-11 px-5 py-2.5",
        sm: "min-h-9 px-4 py-1.5 text-sm [&_svg]:size-4",
        lg: "min-h-14 px-8 py-3.5 text-base",
        icon: "h-11 w-11 min-h-11 w-11 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
