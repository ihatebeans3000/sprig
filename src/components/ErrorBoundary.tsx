// Keeps one broken view from blanking the whole window: shows what went wrong and a way to try again.
// resetKey: when it changes (another file or view), the view is tried again.
import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  resetKey?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="empty-state view-error" role="alert">
        <p>This part of the window ran into a problem and couldn't be drawn.</p>
        <code className="view-error__message">{error.message}</code>
        <button className="btn btn--small" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    );
  }
}
