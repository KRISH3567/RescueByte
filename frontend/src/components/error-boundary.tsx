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
        <div className="mx-auto my-12 max-w-lg rounded-xl border border-[rgba(243,239,230,0.12)] bg-[#151310] p-6">
          <h2 className="font-display text-xl text-[#F3EFE6]">Display recovery needed</h2>
          <p className="mt-2 text-sm text-[#A8A095]">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center rounded-lg bg-[#C9A461] px-4 py-2 text-sm font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
          >
            Reload RescueByte
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
