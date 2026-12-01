import { Nav } from "@/components/ui/Nav";
import { Hero } from "@/components/sections/Hero";
import { About } from "@/components/sections/About";
import { AiWork } from "@/components/sections/AiWork";
import { Experience } from "@/components/sections/Experience";
import { Projects } from "@/components/sections/Projects";
import { Skills } from "@/components/sections/Skills";
import { Education } from "@/components/sections/Education";
import { BuiltWith } from "@/components/sections/BuiltWith";
import { Footer } from "@/components/sections/Footer";

export default function Home() {
  return (
    <>
      <Nav />
      <main id="main">
        <Hero />
        <About />
        <AiWork />
        <Experience />
        <Projects />
        <Skills />
        <Education />
        <BuiltWith />
      </main>
      <Footer />
    </>
  );
}
