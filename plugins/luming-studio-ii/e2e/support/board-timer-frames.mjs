export async function holdBoardTimerRequest(page, studio, request) {
  const method = request === "snapshot" ? "StreamBoardRoomEvents" : "ChangeBoardTimer";
  const url = new URL("/luming.studio.v1.BoardRoomService/" + method, studio.url).href;
  const started = Promise.withResolvers();
  const hold = Promise.withResolvers();
  await page.route(
    url,
    async (route) => {
      started.resolve();
      await hold.promise;
      await route.continue();
    },
    { times: 1 },
  );

  return { requested: started.promise, release: hold.resolve };
}

export async function observeBoardTimerFrames(page, action) {
  const recording = await page.evaluateHandle(() => {
    const trigger = 'button[aria-label="共享计时器"]';
    const dialog = '[role="dialog"][aria-label="共享计时器"]';
    const statuses = ".studio-ui-status-text,.whiteboard-shared-timer__status";
    const frames = [];
    let last;
    let nextFrame;

    function painted(element) {
      const { width, height } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return width > 1 && height > 1 && style.visibility === "visible" && style.clipPath === "none";
    }

    function sample() {
      const anchor = document.querySelector(trigger);
      const panel = document.querySelector(dialog);
      const open = Boolean(panel && painted(panel));
      const notifications = open ? [...panel.querySelectorAll(statuses)] : [];
      const visualStatuses = notifications.filter(painted).map((status) => status.textContent);
      const announcedStatuses = notifications.map((status) => status.textContent).filter(Boolean);
      const textFill = open
        ? [...panel.querySelectorAll("input")].map(
            (input) => getComputedStyle(input).webkitTextFillColor,
          )
        : [];
      const digits = open
        ? panel.querySelector(".whiteboard-shared-timer__digits")?.textContent
        : null;
      const frame = {
        open,
        busy: anchor?.ariaBusy === "true",
        digits,
        visualStatuses,
        announcedStatuses,
        textFill,
      };
      const value = JSON.stringify(frame);
      if (last !== value) {
        frames.push(frame);
        last = value;
      }
      nextFrame = requestAnimationFrame(sample);
    }

    sample();
    return {
      stop: () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => {
            cancelAnimationFrame(nextFrame);
            resolve(frames);
          });
        }),
    };
  });
  let frames;
  try {
    await action();
  } finally {
    frames = await recording.evaluate((capture) => capture.stop());
    await recording.dispose();
  }

  return frames;
}
