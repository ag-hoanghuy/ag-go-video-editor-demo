import { useEffect, useRef, useState } from 'react';

// Khi bật, giá trị trả ra chỉ đổi tối đa một lần mỗi intervalMs (lấy giá trị mới nhất ở cuối nhịp).
export function useThrottledValue<T>(value: T, intervalMs: number, isEnabled: boolean): T {
  const [throttledValue, setThrottledValue] = useState(value);
  const [wasEnabled, setWasEnabled] = useState(isEnabled);
  const lastUpdateRef = useRef(0);

  // Vừa bật thì bắt đầu từ giá trị hiện tại, không trả giá trị cũ của lần bật trước.
  if (wasEnabled !== isEnabled) {
    setWasEnabled(isEnabled);
    setThrottledValue(value);
  }

  useEffect(() => {
    if (!isEnabled) {
      return;
    }

    const delay = Math.max(0, lastUpdateRef.current + intervalMs - performance.now());
    const timer = setTimeout(() => {
      lastUpdateRef.current = performance.now();
      setThrottledValue(value);
    }, delay);

    return () => clearTimeout(timer);
  }, [intervalMs, isEnabled, value]);

  return isEnabled ? throttledValue : value;
}
