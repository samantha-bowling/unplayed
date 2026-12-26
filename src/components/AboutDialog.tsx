import { memo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Mail } from "lucide-react";
import InfomercialScreen from "@/components/InfomercialScreen";
import { CONTACT_EMAIL, FAQ } from "@/lib/about-faq";
import { INFOMERCIAL_WATCH_URL } from "@/lib/infomercial";

interface AboutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The three paragraphs at the top, shared by the dialog and /about. */
export const AboutIntro = () => (
  <>
    <p className="text-lg">Got 400 games in your Steam library and no idea what to play? (Yeah, same.)</p>
    <p>
      Unplayed is your backlog's worst nightmare and your decision fatigue's best friend. It helps you figure out what to play next from your Steam library
      using actual data—like how long games have been out, genre hoarding tendencies, and what your sealed games are worth at today's Steam prices.
    </p>
    <p>
      We help you embrace the chaos, pick something at random, and maybe—just maybe—finally play that game you bought 6 Steam sales ago. No pressure. No
      judgment. Just good ol' fashioned PC gaming indecision at its finest. Or worst. That's for you to decide.
    </p>
  </>
);

/** The infomercial, under the intro in both: where someone who's already joined can find it. */
export const AboutInfomercial = ({ heading: Heading }: { heading: "h2" | "h3" }) => (
  <div className="flex w-full max-w-[480px] flex-col gap-3">
    <Heading className="m-0 font-vt text-3xl font-normal leading-none text-unplayed-amber">As seen on TV</Heading>
    <InfomercialScreen />
    <p className="m-0 text-xs text-[#A8B2A8]">
      Our infomercial. Has sound. Plays from YouTube, or{" "}
      <a href={INFOMERCIAL_WATCH_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
        watch it there ▸
      </a>
    </p>
  </div>
);

const AboutDialog = ({ open, onOpenChange }: AboutDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[80vh] max-w-3xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-2xl font-bold">
          <span className="text-unplayed-mint">About</span>
          <span className="text-unplayed-pink">unplayed.wtf</span>
        </DialogTitle>
      </DialogHeader>

      <div className="mt-4 space-y-4 text-sm text-gray-300">
        <AboutIntro />
      </div>

      <div className="mt-6">
        <AboutInfomercial heading="h3" />
      </div>

      <div className="mt-8">
        <h3 className="mb-4 text-xl font-bold text-unplayed-amber">FAQ (Frequently Avoided Questions)</h3>
        <Accordion type="single" collapsible className="w-full">
          {FAQ.map(([id, q, a]) => (
            <AccordionItem key={id} value={id}>
              <AccordionTrigger className="text-sm font-medium text-unplayed-mint">{q}</AccordionTrigger>
              <AccordionContent className="text-sm text-gray-300">
                <p>{a}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
          <AccordionItem value="more-questions">
            <AccordionTrigger className="text-sm font-medium text-unplayed-mint">I have more questions.</AccordionTrigger>
            <AccordionContent className="text-sm text-gray-300">
              <p className="flex flex-wrap items-center gap-1">
                Cool, we probably have more answers. Email us at
                <a href={`mailto:${CONTACT_EMAIL}`} className="ml-1 flex items-center text-unplayed-pink hover:underline">
                  <Mail className="mr-1 h-4 w-4" />
                  {CONTACT_EMAIL}
                </a>
              </p>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </DialogContent>
  </Dialog>
);

// Memoize the AboutDialog to prevent unnecessary re-renders
export default memo(AboutDialog);
