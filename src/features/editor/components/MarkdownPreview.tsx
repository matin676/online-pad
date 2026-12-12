import React, { memo, useDeferredValue, useEffect, useState } from 'react';
import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Box, Typography } from '@mui/material';
import { sanitizeExternalUrl } from '../../../utils/security';

interface MarkdownPreviewProps {
  content: string;
}

// Tight HTML element allowlist for rendered Markdown AST
const ALLOWED_MARKDOWN_ELEMENTS = [
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'em',
  'del',
  'blockquote',
  'code',
  'pre',
  'ul',
  'ol',
  'li',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'input',
] as const;

const REMARK_PLUGINS = [remarkGfm];

const markdownComponents: Components = {
  a: ({ href, children, ...rest }) => {
    const safeHref = sanitizeExternalUrl(href);
    if (!safeHref) {
      return <span>{children}</span>;
    }
    const isAnchor = safeHref.startsWith('#');
    return (
      <a
        {...rest}
        href={safeHref}
        target={isAnchor ? undefined : '_blank'}
        rel={isAnchor ? undefined : 'noopener noreferrer nofollow'}
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }) => {
    const safeSrc = sanitizeExternalUrl(src);
    // Reject empty/blocked URLs instead of rendering <img src=""> which can re-request current URL
    if (!safeSrc) {
      return alt ? (
        <Typography component="span" variant="caption" sx={{ color: 'text.disabled' }}>
          [{alt}]
        </Typography>
      ) : null;
    }
    return (
      <img
        src={safeSrc}
        alt={alt || ''}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
    );
  },
  input: ({ type, checked }) => {
    // Only allow inert GFM task list checkboxes
    if (type !== 'checkbox') return null;
    return <input type="checkbox" checked={Boolean(checked)} disabled readOnly />;
  },
};

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = memo(({ content }) => {
  const [debouncedContent, setDebouncedContent] = useState(content);
  const deferredContent = useDeferredValue(debouncedContent);

  useEffect(() => {
    // Small docs update nearly immediately; large docs debounce so typing stays 60fps
    const delay = content.length > 8000 ? 250 : 80;
    const timer = setTimeout(() => {
      setDebouncedContent(content);
    }, delay);
    return () => clearTimeout(timer);
  }, [content]);

  return (
    <Box
      sx={{
        height: '100%',
        overflowY: 'auto',
        px: 3,
        py: 1,
        bgcolor: 'background.paper',
        borderRadius: 2,
        border: '1px solid',
        borderColor: 'divider',
        overflowWrap: 'anywhere',
        '&::-webkit-scrollbar': {
          width: '8px',
        },
        '&::-webkit-scrollbar-track': {
          background: 'transparent',
        },
        '&::-webkit-scrollbar-thumb': {
          background: (theme) => (theme.palette.mode === 'light' ? '#e0e0e0' : '#444'),
          borderRadius: '4px',
        },
        '& img': {
          maxWidth: '100%',
          borderRadius: 2,
        },
        '& code': {
          bgcolor: 'action.hover',
          p: 0.5,
          borderRadius: 1,
          fontFamily: 'monospace',
        },
        '& pre': {
          bgcolor: 'action.hover',
          p: 2,
          borderRadius: 2,
          overflowX: 'auto',
        },
        '& table': {
          borderCollapse: 'collapse',
          width: '100%',
          mb: 2,
        },
        '& th, & td': {
          border: '1px solid',
          borderColor: 'divider',
          p: 1,
        },
      }}
    >
      {deferredContent ? (
        <ReactMarkdown
          remarkPlugins={REMARK_PLUGINS}
          skipHtml
          allowedElements={[...ALLOWED_MARKDOWN_ELEMENTS]}
          urlTransform={(url) => sanitizeExternalUrl(url)}
          components={markdownComponents}
        >
          {deferredContent}
        </ReactMarkdown>
      ) : (
        <Typography variant="body2" sx={{ color: 'text.disabled', fontStyle: 'italic', mt: 2 }}>
          Nothing to preview...
        </Typography>
      )}
    </Box>
  );
});

MarkdownPreview.displayName = 'MarkdownPreview';
