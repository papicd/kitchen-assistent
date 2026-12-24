/* eslint-disable @typescript-eslint/no-explicit-any */
declare module '@testing-library/react' {
  export const render: (...args: any[]) => any;
  export const screen: any;
  export const fireEvent: any;
  export const act: any;
  export const renderHook: (...args: any[]) => any;
}

declare namespace jest {
  interface Matchers<R> {
    toBeInTheDocument(): R;
    toBeDisabled(): R;
    toBeEmptyDOMElement(): R;
    toHaveAttribute(name: string, value?: string): R;
    toHaveStyle(css: Record<string, unknown> | string): R;
    toHaveTextContent(text: string | RegExp): R;
  }
}

