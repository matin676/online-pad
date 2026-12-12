import React, { memo, useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';

interface LineNumberGutterProps {
  lineCount: number;
  fontSize: number;
  lineHeightPx: number;
  monospaceFont: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

const OVERSCAN_LINES = 20;

export const LineNumberGutter: React.FC<LineNumberGutterProps> = memo(
  ({ lineCount, fontSize, lineHeightPx, monospaceFont, textareaRef }) => {
    const gutterRef = useRef<HTMLDivElement | null>(null);
    const [scrollTop, setScrollTop] = useState(0);
    const [viewportHeight, setViewportHeight] = useState(600);

    // Measure gutter height dynamically (handles resize, mobile/desktop split toggle, FindReplace collapse)
    useEffect(() => {
      const el = gutterRef.current;
      if (!el) return;

      const updateHeight = () => {
        if (el.clientHeight > 0) {
          setViewportHeight(el.clientHeight);
        }
      };

      updateHeight();

      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(updateHeight);
        ro.observe(el);
        return () => ro.disconnect();
      }

      window.addEventListener('resize', updateHeight);
      return () => window.removeEventListener('resize', updateHeight);
    }, []);

    // Synchronize gutter scrollTop directly with textarea and update virtual window via rAF
    useEffect(() => {
      const textarea = textareaRef.current;
      const gutter = gutterRef.current;
      if (!textarea || !gutter) return;

      let rafId: number | null = null;

      const syncScroll = () => {
        gutter.scrollTop = textarea.scrollTop;
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setScrollTop(textarea.scrollTop);
        });
      };

      syncScroll();
      textarea.addEventListener('scroll', syncScroll, { passive: true });
      return () => {
        textarea.removeEventListener('scroll', syncScroll);
        if (rafId !== null) cancelAnimationFrame(rafId);
      };
    }, [textareaRef, fontSize, lineHeightPx]);

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
      if (textareaRef.current) {
        textareaRef.current.scrollTop += e.deltaY;
      }
    };

    const visibleStart = Math.max(0, Math.floor(scrollTop / lineHeightPx) - OVERSCAN_LINES);
    const visibleCount = Math.ceil(viewportHeight / lineHeightPx) + OVERSCAN_LINES * 2;
    const visibleEnd = Math.min(lineCount, visibleStart + visibleCount);

    const renderedCount = Math.max(0, visibleEnd - visibleStart);
    const totalHeight = lineCount * lineHeightPx + 120;
    const offsetY = visibleStart * lineHeightPx;

    return (
      <Box
        ref={gutterRef}
        onWheel={handleWheel}
        sx={{
          pr: 1.5,
          mr: 1.5,
          borderRight: '1px solid',
          borderColor: 'divider',
          overflowY: 'hidden',
          userSelect: 'none',
          fontFamily: monospaceFont,
          fontSize: `${fontSize}px`,
          lineHeight: `${lineHeightPx}px`,
          color: 'text.disabled',
          minWidth: `${Math.max(2, String(lineCount).length) * 0.7 + 0.5}em`,
          flexShrink: 0,
          height: '100%',
        }}
        aria-hidden="true"
      >
        <div
          style={{
            position: 'relative',
            height: `${totalHeight}px`,
            width: '100%',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              transform: `translateY(${offsetY}px)`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
            }}
          >
            {Array.from({ length: renderedCount }, (_, i) => {
              const lineNum = visibleStart + i + 1;
              return (
                <div
                  key={lineNum}
                  style={{
                    height: `${lineHeightPx}px`,
                    lineHeight: `${lineHeightPx}px`,
                  }}
                >
                  {lineNum}
                </div>
              );
            })}
          </div>
        </div>
      </Box>
    );
  },
);

LineNumberGutter.displayName = 'LineNumberGutter';
