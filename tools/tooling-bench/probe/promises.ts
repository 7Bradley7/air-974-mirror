async function save(): Promise<void> {}
export function handler(): void {
  save(); // floating promise: error silently lost
  [1, 2].forEach(async () => { await save(); }); // misused promise
}
