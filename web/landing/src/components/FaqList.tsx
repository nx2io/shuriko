// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ChevronDown } from 'lucide-react';

interface FaqListProps {
    /** Items sharing a name close each other when one opens. */
    name: string;
    items: readonly { question: string; answer: string }[];
    firstOpen?: boolean;
}

export function FaqList({ name, items, firstOpen = false }: FaqListProps) {
    return (
        <div className="border-t border-border">
            {items.map((item, index) => (
                <details
                    key={item.question}
                    name={name}
                    open={firstOpen && index === 0}
                    className="faq-item border-b border-border"
                >
                    <summary className="py-4 flex items-center justify-between gap-6 text-base font-semibold text-text-primary cursor-pointer">
                        <span className="text-pretty">{item.question}</span>
                        <ChevronDown
                            size={18}
                            className="faq-chevron shrink-0 text-text-muted"
                            aria-hidden="true"
                        />
                    </summary>
                    <p className="m-0 pb-5 max-w-[68ch] text-[15px] leading-relaxed text-text-secondary text-pretty">
                        {item.answer}
                    </p>
                </details>
            ))}
        </div>
    );
}
