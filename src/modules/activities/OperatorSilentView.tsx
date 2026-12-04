import React from "react";

interface OperatorSilentViewProps {
  children?: React.ReactNode;
}

export const OperatorSilentView: React.FC<OperatorSilentViewProps> = ({ children }) => {
  return <div className="p-6">{children ?? null}</div>;
};