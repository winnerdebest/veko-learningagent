"""Generates samples/psych101_memory_lecture.pdf, a realistic multi-page intro psych lecture for testing Veko."""
from pathlib import Path

import pymupdf

OUT = Path(__file__).resolve().parent / "psych101_memory_lecture.pdf"

CSS = """
* { font-family: sans-serif; }
h1 { font-size: 20px; color: #1f2a5a; margin-bottom: 2px; }
h2 { font-size: 14px; color: #3b3fbf; margin-top: 12px; margin-bottom: 4px; }
p, li { font-size: 10.5px; line-height: 1.4; }
.meta { font-size: 9.5px; color: #666; }
.box { background: #f1f3ff; padding: 6px; border-left: 3px solid #3b3fbf; }
"""

PAGES = [
    """
<h1>PSYC 101: Introduction to Psychology</h1>
<p class="meta">Lecture 7: Memory: How We Encode, Store, and Retrieve Information. Prof. R. Alvarez, Fall Semester</p>

<h2>Today's Roadmap</h2>
<ul>
<li>What memory actually is (it's a process, not a video recorder)</li>
<li>The three stages: encoding, storage, retrieval</li>
<li>The Atkinson-Shiffrin multi-store model</li>
<li>Working memory (Baddeley &amp; Hitch)</li>
<li>Types of long-term memory</li>
<li>Why we forget, and why memories get distorted</li>
<li>What the research says about studying (yes, this will help you on the midterm)</li>
</ul>

<h2>1. Memory as a Process</h2>
<p>Memory is the persistence of learning over time through the <b>encoding</b>, <b>storage</b>, and <b>retrieval</b> of information.</p>
<ul>
<li><b>Encoding</b>: getting information into the memory system (e.g., paying attention to a new classmate's name).</li>
<li><b>Storage</b>: retaining encoded information over time.</li>
<li><b>Retrieval</b>: getting information back out when you need it (e.g., remembering that name next week).</li>
</ul>
<p>A failure at <i>any</i> of these stages looks like "forgetting." Often, we never encoded the information in the first place. Classic demo: most people cannot correctly draw the front of a penny despite seeing thousands of them.</p>

<h2>Levels of Processing (Craik &amp; Lockhart, 1972)</h2>
<ul>
<li><b>Shallow processing</b>: encoding based on structure or appearance (what the word looks like) or sound.</li>
<li><b>Deep processing</b>: encoding based on <b>meaning</b> (semantic encoding). Produces much better retention.</li>
<li><b>Self-reference effect</b>: information related to ourselves is remembered especially well.</li>
</ul>
<p class="box">Exam tip: Know the difference between shallow (structural/phonemic) and deep (semantic) processing and be able to identify each from an example.</p>
""",
    """
<h2>2. The Atkinson-Shiffrin Multi-Store Model (1968)</h2>
<p>Proposes that information flows through three separate memory stores:</p>
<ul>
<li><b>Sensory memory</b>: a brief, large-capacity buffer of raw sensory input.
  <ul>
  <li><b>Iconic memory</b> (visual): lasts about a quarter to half a second. Shown by Sperling's (1960) partial-report experiment.</li>
  <li><b>Echoic memory</b> (auditory): lasts about 3 to 4 seconds. This is why you can "replay" what someone just said when you weren't listening.</li>
  </ul>
</li>
<li><b>Short-term memory (STM)</b>: holds information we are actively attending to. Without rehearsal it fades in about 15 to 30 seconds. Capacity: Miller's (1956) "magical number seven, plus or minus two" items; more recent estimates suggest closer to 4 chunks.
  <ul>
  <li><b>Chunking</b>: grouping items into meaningful units increases what STM can hold (e.g., FBI-CIA-NBA instead of F-B-I-C-I-A-N-B-A).</li>
  <li><b>Maintenance rehearsal</b> (repeating) keeps info in STM; <b>elaborative rehearsal</b> (linking to meaning) moves it to LTM.</li>
  </ul>
</li>
<li><b>Long-term memory (LTM)</b>: relatively permanent, essentially unlimited capacity.</li>
</ul>

<h2>Serial Position Effect</h2>
<p>When recalling a list, people remember the first items (<b>primacy effect</b>, since they were rehearsed more and reached LTM) and the last items (<b>recency effect</b>, since they're still in STM) better than the middle items.</p>

<h2>3. Working Memory (Baddeley &amp; Hitch, 1974)</h2>
<p>A newer understanding of short-term memory as an <b>active workspace</b>, not just a passive holding tank. Components:</p>
<ul>
<li><b>Central executive</b>: directs attention and coordinates the other parts (the "boss").</li>
<li><b>Phonological loop</b>: holds verbal and auditory information (your inner voice repeating a phone number).</li>
<li><b>Visuospatial sketchpad</b>: holds visual and spatial information (mentally picturing the route to class).</li>
<li><b>Episodic buffer</b> (added in 2000): integrates information across systems and links to LTM.</li>
</ul>
<p class="box">Why texting while driving is dangerous: tasks that compete for the same component (e.g., two visual tasks) interfere much more than tasks using different components.</p>
""",
    """
<h2>4. Types of Long-Term Memory</h2>
<ul>
<li><b>Explicit (declarative) memory</b>: facts and experiences you can consciously recall and "declare."
  <ul>
  <li><b>Episodic</b>: personal experiences tied to a time and place (your high school graduation).</li>
  <li><b>Semantic</b>: general facts and knowledge (Paris is the capital of France).</li>
  </ul>
</li>
<li><b>Implicit (non-declarative) memory</b>: retained without conscious recollection.
  <ul>
  <li><b>Procedural</b>: skills and habits (riding a bike, typing).</li>
  <li><b>Priming</b>: earlier exposure unconsciously influences later responses.</li>
  <li><b>Classical conditioning</b> effects (e.g., anxiety at the dentist's drill sound).</li>
  </ul>
</li>
</ul>

<h2>The Brain and Memory</h2>
<ul>
<li><b>Hippocampus</b>: critical for forming new explicit memories (consolidation). Patient <b>H.M.</b> had his hippocampi removed in 1953 to treat seizures; afterward he could not form new explicit memories (<b>anterograde amnesia</b>) but could still learn new motor skills, showing implicit memory relies on different systems.</li>
<li><b>Cerebellum and basal ganglia</b>: implicit and procedural memories.</li>
<li><b>Amygdala</b>: emotional memories. Stress hormones make emotional events more memorable (flashbulb memories), though these feel vivid but are not always accurate.</li>
<li><b>Retrograde amnesia</b>: losing memories formed <i>before</i> an injury.</li>
</ul>

<h2>5. Retrieval</h2>
<ul>
<li><b>Recall</b>: retrieving info not currently in awareness (fill-in-the-blank, essay questions).</li>
<li><b>Recognition</b>: identifying previously learned info (multiple choice). Easier than recall.</li>
<li><b>Relearning</b>: learning something faster the second time (Ebbinghaus's "savings").</li>
<li><b>Retrieval cues</b>: memories are held in a web of associations; cues help activate them.</li>
<li><b>Context-dependent memory</b>: recall is better in the same environment where you learned (Godden &amp; Baddeley's 1975 scuba divers recalled words better in the same setting, underwater or on land).</li>
<li><b>State-dependent memory</b>: recall is better in the same internal state (mood or physiological state).</li>
<li><b>Tip-of-the-tongue phenomenon</b>: a temporary retrieval failure.</li>
</ul>
""",
    """
<h2>6. Forgetting</h2>
<ul>
<li><b>Ebbinghaus's forgetting curve</b> (1885): after memorizing nonsense syllables, he found forgetting is rapid at first and then levels off. Much of what we forget is lost within the first day.</li>
<li><b>Encoding failure</b>: the information never made it into LTM.</li>
<li><b>Storage decay</b>: memory traces fade over time.</li>
<li><b>Interference</b>:
  <ul>
  <li><b>Proactive interference</b>: OLD learning disrupts recall of NEW info (you keep writing last year's date).</li>
  <li><b>Retroactive interference</b>: NEW learning disrupts recall of OLD info (learning Spanish makes your high school French harder to recall).</li>
  </ul>
</li>
<li><b>Motivated forgetting / repression</b>: Freud's idea that we push painful memories out of awareness. Modern research finds little support for it.</li>
</ul>
<p class="box">Memory trick: <b>P</b>roactive = <b>P</b>ast interferes. <b>R</b>etroactive = <b>R</b>ecent interferes.</p>

<h2>7. Memory Construction and Distortion</h2>
<ul>
<li>Memories are <b>reconstructed</b> every time we retrieve them, not replayed like a video.</li>
<li><b>Misinformation effect</b> (Loftus &amp; Palmer, 1974): participants watched a car crash video. Those asked how fast the cars were going when they "smashed" into each other estimated higher speeds than those asked about cars that "hit," and were more likely to falsely remember broken glass a week later.</li>
<li><b>Source amnesia</b>: remembering information but forgetting where you got it.</li>
<li><b>Implications</b>: eyewitness testimony can be unreliable; leading questions can create false memories.</li>
</ul>

<h2>8. Applying This: How to Actually Study</h2>
<ul>
<li><b>Spacing effect</b>: distributed practice beats cramming (massed practice) for long-term retention.</li>
<li><b>Testing effect</b> (retrieval practice): actively recalling information strengthens memory more than rereading notes.</li>
<li><b>Deep processing</b>: explain concepts in your own words and connect them to your life.</li>
<li><b>Sleep</b>: memory consolidation happens during sleep. All-nighters hurt retention.</li>
<li><b>Minimize interference</b>: study different subjects with breaks in between, and review right before sleep.</li>
</ul>
<p class="box">Midterm: Chapters 6 &amp; 7. Expect scenario-based questions on interference, the types of LTM, and the serial position effect.</p>
""",
]


def build() -> Path:
    doc = pymupdf.open()
    for html in PAGES:
        page = doc.new_page(width=612, height=792)
        rect = pymupdf.Rect(48, 44, 564, 760)
        page.insert_htmlbox(rect, html, css=CSS)
    doc.save(OUT)
    doc.close()
    return OUT


if __name__ == "__main__":
    print(f"Created {build()}")
