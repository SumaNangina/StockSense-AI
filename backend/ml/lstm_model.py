"""PyTorch LSTM sequence regressor for financial return forecasting."""

from __future__ import annotations

from typing import Optional, Tuple

import numpy as np


class LSTMSequenceWrapper:
    """
    2-layer LSTM neural network trained on standardized rolling feature windows
    to predict next-day log returns with early stopping on chronological validation loss.
    """

    def __init__(
        self,
        seq_len: int = 20,
        hidden_size: int = 40,
        num_layers: int = 2,
        dropout: float = 0.2,
        epochs: int = 35,
        lr: float = 1e-3,
        seed: int = 42,
    ) -> None:
        self.seq_len = seq_len
        self.hidden_size = hidden_size
        self.num_layers = num_layers
        self.dropout = dropout
        self.epochs = epochs
        self.lr = lr
        self.seed = seed
        self.model = None
        self.torch_available = False
        self.device = "cpu"
        self.feature_saliency: Optional[np.ndarray] = None

    @staticmethod
    def _create_sequences(
        X: np.ndarray, y: Optional[np.ndarray], seq_len: int
    ) -> Tuple[np.ndarray, Optional[np.ndarray]]:
        sequences = []
        targets = [] if y is not None else None
        for i in range(seq_len - 1, len(X)):
            sequences.append(X[i - seq_len + 1 : i + 1])
            if y is not None and targets is not None:
                targets.append(y[i])
        seq_arr = np.asarray(sequences, dtype=np.float32)
        tgt_arr = np.asarray(targets, dtype=np.float32) if targets is not None else None
        return seq_arr, tgt_arr

    def fit(
        self,
        X_train: np.ndarray,
        y_train: np.ndarray,
        X_val_with_ctx: np.ndarray,
        y_val_with_ctx: np.ndarray,
        val_len: int,
    ) -> bool:
        try:
            import torch
            import torch.nn as nn
            from torch.utils.data import DataLoader, TensorDataset
        except ImportError:
            self.torch_available = False
            return False

        self.torch_available = True
        torch.manual_seed(self.seed)
        np.random.seed(self.seed)

        class _LSTMNet(nn.Module):
            def __init__(self, n_features: int, hidden: int, layers: int, drop: float) -> None:
                super().__init__()
                self.lstm = nn.LSTM(
                    input_size=n_features,
                    hidden_size=hidden,
                    num_layers=layers,
                    batch_first=True,
                    dropout=drop if layers > 1 else 0.0,
                )
                self.head = nn.Sequential(
                    nn.Dropout(drop),
                    nn.Linear(hidden, 16),
                    nn.GELU(),
                    nn.Linear(16, 1),
                )

            def forward(self, x: torch.Tensor) -> torch.Tensor:
                out, _ = self.lstm(x)
                last_hidden = out[:, -1, :]
                return self.head(last_hidden).squeeze(-1)

        X_tr_seq, y_tr_seq = self._create_sequences(X_train, y_train, self.seq_len)
        X_val_all_seq, y_val_all_seq = self._create_sequences(
            X_val_with_ctx, y_val_with_ctx, self.seq_len
        )
        X_val_seq = X_val_all_seq[-val_len:]
        y_val_seq = y_val_all_seq[-val_len:] if y_val_all_seq is not None else None

        if len(X_tr_seq) < 32 or len(X_val_seq) < 5 or y_tr_seq is None or y_val_seq is None:
            return False

        net = _LSTMNet(X_train.shape[1], self.hidden_size, self.num_layers, self.dropout)
        optimizer = torch.optim.AdamW(net.parameters(), lr=self.lr, weight_decay=1e-3)
        criterion = nn.HuberLoss(delta=0.02)

        dataset = TensorDataset(torch.from_numpy(X_tr_seq), torch.from_numpy(y_tr_seq))
        loader = DataLoader(dataset, batch_size=32, shuffle=False)

        x_val_t = torch.from_numpy(X_val_seq)
        y_val_t = torch.from_numpy(y_val_seq)

        best_val_loss = float("inf")
        best_state = None
        patience = 7
        patience_ctr = 0

        for _ in range(self.epochs):
            net.train()
            for bx, by in loader:
                optimizer.zero_grad()
                pred = net(bx)
                loss = criterion(pred, by)
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
                optimizer.step()

            net.eval()
            with torch.no_grad():
                val_pred = net(x_val_t)
                val_loss = float(criterion(val_pred, y_val_t).item())

            if val_loss < best_val_loss - 1e-7:
                best_val_loss = val_loss
                best_state = {k: v.clone() for k, v in net.state_dict().items()}
                patience_ctr = 0
            else:
                patience_ctr += 1
                if patience_ctr >= patience:
                    break

        if best_state is not None:
            net.load_state_dict(best_state)
        net.eval()
        self.model = net

        # Compute gradient-based input saliency on validation sequences
        try:
            x_sal = x_val_t.clone().detach().requires_grad_(True)
            out = net(x_sal).sum()
            out.backward()
            if x_sal.grad is not None:
                # Average absolute gradient across batch and sequence timesteps
                sal = x_sal.grad.abs().mean(dim=(0, 1)).detach().cpu().numpy()
                total = float(sal.sum())
                if total > 0:
                    self.feature_saliency = sal / total
        except Exception:
            self.feature_saliency = None

        return True

    def predict_from_context(self, X_with_ctx: np.ndarray, target_len: int) -> np.ndarray:
        """Predict target_len returns using X_with_ctx containing at least seq_len - 1 prefix rows."""
        if self.model is None:
            return np.zeros(target_len, dtype=np.float64)

        import torch

        X_seq, _ = self._create_sequences(X_with_ctx, None, self.seq_len)
        X_tail = X_seq[-target_len:]
        self.model.eval()
        with torch.no_grad():
            preds = self.model(torch.from_numpy(X_tail)).cpu().numpy().astype(np.float64)
        return preds

    def predict_next(self, X_recent_window: np.ndarray) -> float:
        """Predict a single step from a (seq_len, n_features) scaled window."""
        if self.model is None or len(X_recent_window) < self.seq_len:
            return 0.0

        import torch

        seq = X_recent_window[-self.seq_len :][None, :, :].astype(np.float32)
        self.model.eval()
        with torch.no_grad():
            return float(self.model(torch.from_numpy(seq)).item())
