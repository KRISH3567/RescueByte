"use client";

import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || "Unexpected interface error" };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-12 max-w-lg rounded-xl border border-[#D8D4CC] bg-[#FFFFFF] p-6">
          <h2 className="text-xl font-semibold tracking-[-0.015em] text-[#141917]">Display recovery needed</h2>
          <p className="mt-2 text-sm text-[#4A554E]">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center rounded-lg bg-[#134E32] px-4 py-2 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
          >
            Reload RescueByte
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
