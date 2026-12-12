import React, { memo, useDeferredValue, useMemo } from 'react';
import { Box, Typography, IconButton, Tooltip } from '@mui/material';
import { Minus, Plus, Type } from 'lucide-react';
import { MIN_FONT_SIZE, MAX_FONT_SIZE } from '../../../utils/security';

interface StatusBarProps {
  text: string;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  isLocked: boolean;
}

const FONT_STEP = 2;

function isWhitespaceCode(code: number): boolean {
  return (
    code === 32 || // space
    code === 9 || // \t
    code === 10 || // \n
    code === 13 || // \r
    code === 11 || // \v
    code === 12 || // \f
    code === 160 // nbsp
  );
}

/**
 * Zero-allocation O(N) text statistics scan.
 * Avoids creating massive intermediate arrays from .split(/\s+/) on 250k+ char pads.
 */
function computeTextStats(text: string): { wordCount: number; charCount: number; lineCount: number } {
  const len = text.length;
  if (len === 0) {
    return { wordCount: 0, charCount: 0, lineCount: 0 };
  }

  let wordCount = 0;
  let lineCount = 1;
  let inWord = false;

  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code === 10) {
      lineCount++;
    }
    if (isWhitespaceCode(code)) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      wordCount++;
    }
  }

  return { wordCount, charCount: len, lineCount };
}

export const StatusBar: React.FC<StatusBarProps> = memo(
  ({ text, fontSize, onFontSizeChange, isLocked }) => {
    const deferredText = useDeferredValue(text);
    const { wordCount, charCount, lineCount } = useMemo(
      () => computeTextStats(deferredText),
      [deferredText],
    );

    return (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: { xs: 1.5, md: 3 },
          py: 0.5,
          borderTop: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          minHeight: 36,
          gap: 2,
          flexShrink: 0,
        }}
      >
        {/* Stats */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, sm: 3 }, flexWrap: 'wrap' }}>
          <Typography variant="caption" sx={{ color: 'text.disabled', fontVariantNumeric: 'tabular-nums' }}>
            {wordCount.toLocaleString()} word{wordCount !== 1 ? 's' : ''}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.disabled', fontVariantNumeric: 'tabular-nums' }}>
            {charCount.toLocaleString()} char{charCount !== 1 ? 's' : ''}
          </Typography>
          <Typography
            variant="caption"
            sx={{ color: 'text.disabled', fontVariantNumeric: 'tabular-nums', display: { xs: 'none', sm: 'block' } }}
          >
            {lineCount.toLocaleString()} line{lineCount !== 1 ? 's' : ''}
          </Typography>
          {isLocked && (
            <Typography variant="caption" sx={{ color: 'error.main', fontWeight: 600 }}>
              READ-ONLY
            </Typography>
          )}
        </Box>

        {/* Font size controls */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <Tooltip title="Decrease font size">
            <span>
              <IconButton
                size="small"
                onClick={() => onFontSizeChange(Math.max(MIN_FONT_SIZE, fontSize - FONT_STEP))}
                disabled={fontSize <= MIN_FONT_SIZE}
                sx={{ minWidth: 28, minHeight: 28 }}
              >
                <Minus size={14} />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Font size">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 48, justifyContent: 'center' }}>
              <Type size={12} style={{ opacity: 0.5 }} />
              <Typography variant="caption" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>
                {fontSize}px
              </Typography>
            </Box>
          </Tooltip>
          <Tooltip title="Increase font size">
            <span>
              <IconButton
                size="small"
                onClick={() => onFontSizeChange(Math.min(MAX_FONT_SIZE, fontSize + FONT_STEP))}
                disabled={fontSize >= MAX_FONT_SIZE}
                sx={{ minWidth: 28, minHeight: 28 }}
              >
                <Plus size={14} />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      </Box>
    );
  },
);

StatusBar.displayName = 'StatusBar';
