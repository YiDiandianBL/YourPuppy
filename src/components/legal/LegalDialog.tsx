import { CircleAlert, ScrollText, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LEGAL_CONTACT, LEGAL_DOCUMENTS, LEGAL_OPERATOR, type LegalDocumentKey } from '@/lib/legal';

interface LegalDialogProps {
  documentKey: LegalDocumentKey;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function LegalDialog({ documentKey, open, onOpenChange }: LegalDialogProps) {
  const document = LEGAL_DOCUMENTS[documentKey];
  const placeholder = LEGAL_OPERATOR === '待补充' || LEGAL_CONTACT === '待补充';
  const Icon = documentKey === 'terms' ? ScrollText : ShieldCheck;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-lg overflow-hidden">
        <DialogHeader className="relative gap-1.5 pr-10 text-left">
          <span
            aria-hidden="true"
            className="mb-1 flex h-12 w-12 rotate-[-3deg] items-center justify-center rounded-[18px] bg-primary text-on-primary shadow-[0_3px_0_rgba(62,31,14,0.14)]"
          >
            <Icon className="h-6 w-6" strokeWidth={2.3} />
          </span>
          <DialogTitle>{document.title}</DialogTitle>
          <DialogDescription>更新日期：{document.updatedAt}</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 max-h-[calc(88dvh-13rem)] space-y-4 overflow-y-auto px-1 pb-1 pr-2 text-[13px] leading-relaxed text-on-surface-variant">
          {placeholder ? (
            <div className="flex items-start gap-2.5 rounded-[20px] bg-lemon-container px-3.5 py-3 text-xs font-medium leading-relaxed text-on-lemon-container">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>运营者名称和联系邮箱尚未填写，当前为开发测试版本；正式公开前会补充完整信息。</p>
            </div>
          ) : null}
          <p className="rounded-[20px] bg-secondary-container/60 px-3.5 py-3 text-[13px] font-semibold leading-relaxed text-on-secondary-container">
            {document.intro}
          </p>
          {document.sections.map((section) => (
            <section key={section.heading} className="space-y-1.5">
              <h3 className="flex items-center gap-2 pt-1 text-[15px] font-extrabold leading-snug text-on-surface">
                <span
                  aria-hidden="true"
                  className="h-4 w-1.5 shrink-0 rounded-full bg-brand-orange"
                />
                {section.heading}
              </h3>
              <div className="space-y-1.5 pl-0.5">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
          <div className="h-1" aria-hidden="true" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
