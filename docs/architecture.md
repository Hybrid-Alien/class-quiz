# Four deployment models

| Stage | Request path | Data location |
| --- | --- | --- |
| VM | Host browser → Nginx:80 → Gunicorn:8000 | MySQL on Ubuntu VM |
| Docker | Host browser:8080 → Flask app container:8000 → db:3306 | MySQL named volume |
| K8s | Browser → NodePort Service → 2 (or 4) application Pods → mysql Service | MySQL Pod + PVC |
| Hybrid | Browser → NodePort Service → app Pods → Ubuntu VM IP:3306 | MySQL on Stage 1 VM |

```mermaid
flowchart LR
  User[Host browser] --> Service[Service / NodePort]
  subgraph Cluster[Minikube Kubernetes]
    Service --> P1[App Pod 1]
    Service --> P2[App Pod 2]
    Image[Stage 2 container image] -.-> P1
    Image -.-> P2
  end
  P1 -->|Private VM IP port 3306| DB
  P2 -->|Private VM IP port 3306| DB
  subgraph VM[Stage 1 Ubuntu VM]
    DB[(MySQL database)]
    DB --> Disk[(VM disk)]
  end
```

Application replicas are stateless; Kubernetes can replace or scale them without losing quiz results. The database is separated from the app lifecycle and stores data persistently on the VM. The same container image is reused, and only database configuration changes.
