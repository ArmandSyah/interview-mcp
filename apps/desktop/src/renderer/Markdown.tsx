import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Streaming changes only the current reply. Avoid parsing every earlier message again.
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{ a: ({ children }) => <span className="external-label">{children}</span> }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
