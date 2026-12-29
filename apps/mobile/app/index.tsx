import { Redirect, type Href } from "expo-router";
import { useApp } from "../src/app-state";
import { startPage } from "../src/where";

export default function Index() {
  const { me, langChosen } = useApp();
  return <Redirect href={startPage(me, langChosen) as Href} />;
}
