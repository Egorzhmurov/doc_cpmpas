export const validId = (id) => /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id));
