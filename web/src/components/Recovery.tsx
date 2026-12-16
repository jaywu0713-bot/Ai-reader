import { Component, type ReactNode } from "react";
export class Recovery extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" className="empty">
        页面暂时无法打开，请检查网络或刷新以获取最新版本。{" "}
        <button className="borderBtn" onClick={() => location.reload()}>
          重新加载
        </button>
      </section>
    );
  }
}
