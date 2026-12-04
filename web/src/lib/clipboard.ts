export async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below for insecure contexts or strict permissions
    }
  }
  if (typeof document === "undefined") return false;
  const el = document.createElement("textarea");
  try {
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    el.remove();
  }
}
