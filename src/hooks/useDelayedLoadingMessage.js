import { useEffect, useState } from 'react';

const MESSAGE_DELAY_MS = 9000;
export const SLOW_LOADING_MESSAGE = 'This is taking a little longer than usual. Thanks for your patience.';

export default function useDelayedLoadingMessage(isLoading, resetKey) {
  const [messageVisible, setMessageVisible] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setMessageVisible(false);
      return undefined;
    }

    setMessageVisible(false);
    const timer = setTimeout(() => setMessageVisible(true), MESSAGE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isLoading, resetKey]);

  return messageVisible;
}
