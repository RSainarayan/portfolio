import { Sidebar } from "@/components/ui/Sidebar";
import { TopBar } from "@/components/ui/TopBar";
import { CommandMenu, CommandMenuTrigger } from "@/components/ui/CommandMenu";
import { About } from "@/components/sections/About";
import { AiWork } from "@/components/sections/AiWork";
import { Experience } from "@/components/sections/Experience";
import { Projects } from "@/components/sections/Projects";
import { Skills } from "@/components/sections/Skills";
import { Education } from "@/components/sections/Education";
import { BuiltWith } from "@/components/sections/BuiltWith";
import { Contact } from "@/components/sections/Contact";
import { CursorGlow } from "@/components/ui/CursorGlow";
import { DepthHero } from "@/components/sections/DepthHero";
import { Footer } from "@/components/sections/Footer";

export default function Home() {
  return (
    <div>
      <CursorGlow />
      <CommandMenu />
      <TopBar>
        <CommandMenuTrigger />
      </TopBar>
      <main id="main">
        <DepthHero />
        <div className="mx-auto max-w-6xl px-6 lg:flex lg:gap-16">
          <Sidebar>
            <CommandMenuTrigger />
          </Sidebar>
          <div className="min-w-0 lg:w-[60%] lg:py-16">
            <About />
            <AiWork />
            <Experience />
            <Projects />
            <Skills />
            <Education />
            <BuiltWith />
            <Contact />
          </div>
        </div>
      </main>
      <div className="mx-auto max-w-6xl px-6">
        <Footer />
      </div>
    </div>
  );
}
