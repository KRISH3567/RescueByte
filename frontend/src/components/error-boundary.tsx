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
        <div className="mx-auto my-12 max-w-lg border border-[#E7E5E4] bg-white p-6 rounded-xl">
          <h2 className="text-lg font-semibold text-[#1C2420]">Display recovery needed</h2>
          <p className="mt-2 text-sm text-[#5F6B63]">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex items-center px-4 py-2 rounded-lg bg-[#14532D] text-white text-sm font-medium hover:bg-[#166534]"
          >
            Reload RescueByte
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
