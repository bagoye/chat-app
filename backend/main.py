from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import json

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "https://*.vercel.app",  # 배포 후 Vercel URL
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ConnectionManager:
    def __init__(self):
        # nickname → WebSocket 매핑
        self.active_connections: dict[str, WebSocket] = {}

    async def connect(self, websocket: WebSocket, nickname: str):
        await websocket.accept()
        self.active_connections[nickname] = websocket
        await self.broadcast({"type": "system", "sender": "system", "message": f"🟢 {nickname} 입장!"})

    def disconnect(self, nickname: str):
        self.active_connections.pop(nickname, None)

    async def broadcast(self, data: dict):
        disconnected = []
        for nickname, connection in self.active_connections.items():
            try:
                await connection.send_text(json.dumps(data, ensure_ascii=False))
            except Exception:
                disconnected.append(nickname)
        for nickname in disconnected:
            self.active_connections.pop(nickname, None)

manager = ConnectionManager()

@app.get("/")
def health_check():
    return {"status": "ok"}

@app.websocket("/ws/{nickname}")
async def websocket_endpoint(websocket: WebSocket, nickname: str):
    # 닉네임 중복 체크
    if nickname in manager.active_connections:
        await websocket.close(code=4001)
        return

    await manager.connect(websocket, nickname)
    try:
        while True:
            text = await websocket.receive_text()
            await manager.broadcast({
                "type": "message",
                "sender": nickname,
                "message": text,
            })
    except WebSocketDisconnect:
        manager.disconnect(nickname)
        await manager.broadcast({
            "type": "system",
            "sender": "system",
            "message": f"🔴 {nickname} 퇴장",
        })