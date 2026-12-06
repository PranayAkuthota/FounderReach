import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { CheckCircle2, Globe, HelpCircle, MailCheck, ShieldAlert, Sparkles } from 'lucide-react';
import {
  CONFIDENCE_LABELS,
  CONTACT_CONFIDENCE_LABELS,
  type ContactConfidence,
  type DataConfidence,
} from '@founderreach/shared';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        neutral: 'border-border bg-secondary text-secondary-foreground',
        primary: 'border-primary/20 bg-accent text-accent-foreground',
        success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        warning: 'border-amber-200 bg-amber-50 text-amber-800',
        danger: 'border-red-200 bg-red-50 text-red-800',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

const confidenceConfig: Record<
  DataConfidence,
  { variant: BadgeProps['variant']; icon: React.ComponentType<{ className?: string }> }
> = {
  PUBLIC: { variant: 'primary', icon: Globe },
  VERIFIED: { variant: 'success', icon: CheckCircle2 },
  INFERRED: { variant: 'warning', icon: Sparkles },
  UNKNOWN: { variant: 'neutral', icon: HelpCircle },
};

export function ConfidenceBadge({
  confidence,
  className,
}: {
  confidence: DataConfidence;
  className?: string;
}) {
  const { variant, icon: Icon } = confidenceConfig[confidence];
  return (
    <Badge variant={variant} className={cn('font-medium', className)}>
      <Icon className="h-3 w-3" />
      <span>{CONFIDENCE_LABELS[confidence]}</span>
    </Badge>
  );
}

const contactConfidenceConfig: Record<
  ContactConfidence,
  { variant: BadgeProps['variant']; icon: React.ComponentType<{ className?: string }> }
> = {
  PUBLICLY_LISTED: { variant: 'primary', icon: Globe },
  DOMAIN_VERIFIED: { variant: 'success', icon: ShieldAlert },
  INFERRED: { variant: 'warning', icon: Sparkles },
  MAILBOX_VERIFIED: { variant: 'success', icon: MailCheck },
  UNKNOWN: { variant: 'neutral', icon: HelpCircle },
};

export function ContactConfidenceBadge({
  confidence,
  className,
}: {
  confidence: ContactConfidence;
  className?: string;
}) {
  const { variant, icon: Icon } = contactConfidenceConfig[confidence];
  return (
    <Badge variant={variant} className={cn('font-medium', className)}>
      <Icon className="h-3 w-3" />
      <span>{CONTACT_CONFIDENCE_LABELS[confidence]}</span>
    </Badge>
  );
}

