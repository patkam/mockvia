import { createContext, useContext } from "react";

const GraphqlContext = createContext(false);

export const GraphqlProvider = GraphqlContext.Provider;

export const useIsGraphql = () => useContext(GraphqlContext);
