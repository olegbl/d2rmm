import useSavedState from 'renderer/react/hooks/useSavedState';
import React, { useContext, useMemo } from 'react';

type IIsEnabled = boolean;
type ISetIsEnabled = React.Dispatch<React.SetStateAction<IIsEnabled>>;

type IIsReplaceSymlinksContext = {
  isEnabled: IIsEnabled;
  setIsEnabled: ISetIsEnabled;
};

export const Context = React.createContext<IIsReplaceSymlinksContext | null>(
  null,
);

export function useIsReplaceSymlinks(): [IIsEnabled, ISetIsEnabled] {
  const context = useContext(Context);
  if (context == null) {
    throw new Error(
      'useIsReplaceSymlinks must be used within a IsReplaceSymlinksContextProvider',
    );
  }
  return [context.isEnabled, context.setIsEnabled];
}

type Props = {
  children: React.ReactNode;
};

export function IsReplaceSymlinksContextProvider({
  children,
}: Props): JSX.Element {
  const [isEnabled, setIsEnabled] = useSavedState<IIsEnabled>(
    'replace-symlinks',
    false,
    (bool) => String(bool),
    (str) => str === 'true',
  );

  const context = useMemo(
    (): IIsReplaceSymlinksContext => ({
      isEnabled,
      setIsEnabled,
    }),
    [isEnabled, setIsEnabled],
  );

  return <Context.Provider value={context}>{children}</Context.Provider>;
}
