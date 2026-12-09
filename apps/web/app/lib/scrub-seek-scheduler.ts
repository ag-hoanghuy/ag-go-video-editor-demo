export interface ScrubSeekScheduler<T> {
  request: (target: T) => void;
  reset: () => void;
}

export function createScrubSeekScheduler<T>(
  startSeek: (target: T) => Promise<void>,
  areTargetsEqual: (left: T, right: T) => boolean,
  onError?: (target: T, error: unknown) => void,
): ScrubSeekScheduler<T> {
  let latestTarget: T | null = null;
  let completedTarget: T | null = null;
  let isSeeking = false;
  let generation = 0;
  let activeOperationId = 0;

  const startLatestSeek = () => {
    const target = latestTarget;

    if (isSeeking || target === null) {
      return;
    }

    if (completedTarget !== null && areTargetsEqual(completedTarget, target)) {
      latestTarget = null;
      return;
    }

    isSeeking = true;
    const operationGeneration = generation;
    const operationId = ++activeOperationId;
    let seek: Promise<void>;

    try {
      seek = startSeek(target);
    } catch (error) {
      seek = Promise.reject(error);
    }

    void seek.then(
      () => finishSeek(target, operationGeneration, operationId),
      (error: unknown) => {
        if (operationGeneration === generation) {
          onError?.(target, error);
        }

        finishSeek(target, operationGeneration, operationId, false);
      },
    );
  };

  const finishSeek = (
    target: T,
    operationGeneration: number,
    operationId: number,
    succeeded = true,
  ) => {
    if (operationId !== activeOperationId) {
      return;
    }

    isSeeking = false;

    const operationIsCurrent = operationGeneration === generation;

    if (operationIsCurrent && succeeded) {
      completedTarget = target;
    }

    if (latestTarget === null) {
      return;
    }

    if (areTargetsEqual(latestTarget, target)) {
      if (operationIsCurrent) {
        latestTarget = null;
      } else {
        startLatestSeek();
      }

      return;
    }

    startLatestSeek();
  };

  return {
    request(target) {
      latestTarget = target;
      startLatestSeek();
    },
    reset() {
      generation += 1;
      latestTarget = null;
      completedTarget = null;
    },
  };
}
