import { useRef, useState } from 'react';

export function useDialogSave(onClose: () => void, failure: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);

  function handleClose() {
    if (!pending.current) {
      onClose();
    }
  }

  function showFailure(cause: unknown) {
    setError(cause instanceof Error && cause.message ? cause.message : failure);
  }

  async function saveOnce(save: () => Promise<boolean | void>) {
    if (pending.current) {
      return;
    }

    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if ((await save()) === false) {
        setError(failure);
      } else {
        onClose();
      }
    } catch (cause) {
      showFailure(cause);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function submit(save: () => Promise<boolean | void>) {
    saveOnce(save).catch(showFailure);
  }

  return { busy, error, handleClose, submit };
}
