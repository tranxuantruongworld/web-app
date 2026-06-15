/**
 * useHexRecommendation
 * ─────────────────────
 * Hook quản lý state recommend: chọn driver, stream text giải thích.
 * Hoàn toàn tách biệt khỏi thuật toán cụ thể — nhận `algorithm` từ bên ngoài.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  RecommendationAlgorithm,
  HexRecommendation,
} from '@/components/driver-recommend/algorithms/index';

export type { HexRecommendation };

interface UseHexRecommendationResult {
  selectedRec: HexRecommendation | null;
  setSelectedRec: (rec: HexRecommendation | null) => void;
  streamedText: string;
  isStreaming: boolean;
  triggerStream: (rec: HexRecommendation) => void;
}

export function useHexRecommendation(
  algorithm: RecommendationAlgorithm
): UseHexRecommendationResult {
  const [selectedRec, setSelectedRec] = useState<HexRecommendation | null>(
    null
  );
  const [streamedText, setStreamedText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const streamTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const charIndexRef = useRef(0);

  const clearStream = useCallback(() => {
    if (streamTimerRef.current) {
      clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
  }, []);

  const triggerStream = useCallback(
    (rec: HexRecommendation) => {
      clearStream();
      setSelectedRec(rec);
      setStreamedText('');
      setIsStreaming(true);

      const fullText = algorithm.buildReasonText(rec);
      charIndexRef.current = 0;

      const tick = () => {
        const idx = charIndexRef.current;
        if (idx >= fullText.length) {
          setIsStreaming(false);
          return;
        }
        const chunkSize = Math.floor(Math.random() * 4) + 3;
        charIndexRef.current = Math.min(idx + chunkSize, fullText.length);
        setStreamedText(fullText.slice(0, charIndexRef.current));
        const delay = 18 + Math.random() * 22;
        streamTimerRef.current = setTimeout(tick, delay);
      };

      streamTimerRef.current = setTimeout(tick, 80);
    },
    [clearStream, algorithm]
  );

  const [prevAlgorithm, setPrevAlgorithm] = useState(algorithm);

  if (algorithm !== prevAlgorithm) {
    setPrevAlgorithm(algorithm);
    setSelectedRec(null);
    setStreamedText('');
    setIsStreaming(false);
  }

  // Clear timer when algorithm changes
  useEffect(() => {
    if (streamTimerRef.current) {
      clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
  }, [algorithm]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (streamTimerRef.current) {
        clearTimeout(streamTimerRef.current);
      }
    };
  }, []);

  return {
    selectedRec,
    setSelectedRec,
    streamedText,
    isStreaming,
    triggerStream,
  };
}
