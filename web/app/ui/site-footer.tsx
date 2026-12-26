/** What the project is made with, at the bottom of every page. In English on purpose. */
export function SiteFooter() {
  return (
    <footer className="site-footer" lang="en">
      <p>
        Created with Bambu, Blink,{" "}
        <a href="https://docs.ultralytics.com/models/yolo26/" target="_blank">YOLO</a>,{" "}
        <a href="https://huggingface.co/johnlian/WingCLIP-0.3" target="_blank">WingCLIP</a> and{" "}
        <svg viewBox="0 0 24 24" role="img" aria-label="love">
          <path d="M12 21 C5 15.5 2.5 12 2.5 8.3 C2.5 5.2 4.8 3 7.5 3 C9.4 3 11.1 4 12 5.8 C12.9 4 14.6 3 16.5 3 C19.2 3 21.5 5.2 21.5 8.3 C21.5 12 19 15.5 12 21 Z" />
        </svg>
        <br />
        No birds were harmed.
      </p>
    </footer>
  );
}
