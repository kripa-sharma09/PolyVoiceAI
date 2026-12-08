# PolyVoice AI – Experimental Offline Multilingual Voice Assistant

PolyVoice AI is an experimental project developed to explore building a multilingual voice assistant that operates entirely offline, without depending on external APIs.

The project combines speech recognition, locally running language models, and text-to-speech technologies to create a voice-based interaction system.

The main objective was to understand how different open-source AI technologies can be integrated to build an offline voice assistant.

## Demo

Here is a demonstration of my experimental offline multilingual voice assistant, PolyVoice AI.

[Watch PolyVoice AI Demo](demo/auto-detect-eng.mp4)


![PolyVoice AI Interface](demo/polyvoice-interface.png)

The demo is intended to showcase the application's interface and the voice interaction workflow.

**Features demonstrated:**
- Voice input through the microphone
- Speech-to-text transcription using Faster-Whisper
- Local AI response generation using Ollama and Gemma 3
- Speech output using Piper TTS
- Language selection and conversation history

**Note:** This is an experimental prototype. Transcription accuracy and response time may vary depending on the hardware, language, and locally available voice models.


## Technologies Explored

| Technology | Purpose |
|---|---|
| Python | Backend development |
| Faster-Whisper | Speech recognition and transcription |
| Ollama | Running language models locally |
| Gemma 3 (4B) | Local AI response generation |
| Piper TTS | Offline text-to-speech |
| FastAPI | Backend API development |
| React | Frontend development |
| Vite | Frontend development server |

## Features Explored

- Voice input through a microphone
- Speech-to-text transcription
- AI response generation using a locally running language model
- Text-to-speech output using Piper
- Language selection and speech language detection
- Conversation history
- React frontend and FastAPI backend integration
- Local model execution without external API calls

## System Requirements

The project was developed and tested in the following environment:

- **Operating System:** Windows 11
- **RAM:** 8 GB
- **GPU:** No dedicated GPU
- **Python:** Python 3.11
- **Ollama:** Required to run the local language model

**Note:** Running larger AI models on CPU-based systems with limited RAM may result in slower processing.

## Project Structure

```text
PolyVoiceAI/
│
├── backend/
│   ├── main.py
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
├── demo/
│   └── auto-detect-eng.mp4
│
├── .gitignore
└── README.md
```

Large model files, virtual environments, dependencies, and test audio files are excluded from the Git repository.

## Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/kripa-sharma09/PolyVoiceAI
cd PolyVoiceAI
```

### 2. Set Up the Backend

Open a terminal in the project folder:

```bash
cd backend
python -m venv venv
```

Activate the virtual environment on Windows:

```bash
venv\Scripts\activate
```

Install the Python dependencies:

```bash
pip install -r requirements.txt
```

### 3. Set Up Ollama

Install Ollama and download the Gemma 3 model:

```bash
ollama pull gemma3:4b
```

Make sure Ollama is running before using the application.

### 4. Configure Piper Voice Models

Download the Piper voice models required by the application and place the corresponding `.onnx` and `.onnx.json` files in the backend directory.

The application can only generate speech for languages with configured and available Piper voice models.

### 5. Start the Backend

From the backend directory, run:

```bash
uvicorn main:app --reload
```

The FastAPI backend will be available at:

```text
http://127.0.0.1:8000
```

### 6. Set Up the Frontend

Open another terminal:

```bash
cd frontend
npm install
```

Start the frontend:

```bash
npm run dev
```

Open the local URL displayed in the terminal, usually:

```text
http://localhost:5173
```

**Compatibility note:** These instructions describe the intended local setup. Python, Node.js, model, and package compatibility should be verified on the machine before treating the setup as tested.

## Challenges Faced and Limitations

During development, I encountered several practical challenges:

- Speech transcription was not consistently accurate in every interaction.
- Local response generation using Gemma 3 (4B) was slow on my CPU-based system.
- The complete process of speech recognition, AI response generation, and speech synthesis introduced significant delays.
- Multilingual voice synthesis was limited by the availability of configured Piper voice models.
- Running multiple AI components locally required more system resources than my hardware could comfortably provide.

Because of these limitations, the prototype did not achieve the smooth and reliable real-time experience I initially expected.

## Learning Outcomes

Through this project, I gained practical experience in:

- Integrating speech recognition into an application.
- Running and experimenting with local LLMs using Ollama.
- Exploring offline text-to-speech using Piper.
- Developing APIs using FastAPI.
- Connecting a React frontend with a Python backend.
- Understanding the hardware and performance limitations of running AI models locally.
- Identifying practical challenges in building multilingual voice applications.

## Future Improvements

- Improve speech transcription accuracy.
- Reduce local model inference time.
- Optimize the complete voice interaction pipeline.
- Expand multilingual voice support.
- Explore more efficient models for CPU-based systems.
- Improve the overall real-time conversation experience.

## Deployment Status

**Experimental local prototype.**

PolyVoice AI is designed to run locally using Ollama, Faster-Whisper, and Piper. It is not currently deployed as a hosted application.

## Project Status

**Experimental prototype –** Built to explore offline AI technologies, integrate multiple open-source components, and understand the practical challenges of developing a multilingual voice assistant without external APIs.