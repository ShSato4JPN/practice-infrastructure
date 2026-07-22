ECS クラスタ（司令塔）
   │「コンテナ動かして」
   ▼
Capacity Provider（仲介役）──「EC2どこ? ASGさんお願い」
   ▼
ASG（EC2の管理人）── EC2 × 1 を起動・維持
   ▼
EC2（土台）
   └ backend コンテナ（動く）
        ↑
   SG（門番）が ALB→EC2 の通信を許可 ← 今回開通させた

- ASG：EC2を用意・維持する。
- Capacity Provider：そのASGのEC2群を、ECSに使わせる仲介。
- SG：各リソース間の通信を許可/拒否する門番。
