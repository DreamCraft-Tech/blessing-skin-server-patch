<?php

namespace App\Exceptions;

use App\Http\Controllers\MarketController;
use App\Services\Unzip;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Exceptions\Handler as ExceptionHandler;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Str;
use Laravel\Passport\Exceptions\MissingScopeException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use WeakMap;

class Handler extends ExceptionHandler
{
    /**
     * A list of the exception types that should not be reported.
     */
    protected $dontReport = [
        \Illuminate\Auth\AuthenticationException::class,
        \Illuminate\Auth\Access\AuthorizationException::class,
        \Symfony\Component\HttpKernel\Exception\HttpException::class,
        \Illuminate\Validation\ValidationException::class,
        \Illuminate\Session\TokenMismatchException::class,
        ModelNotFoundException::class,
        PrettyPageException::class,
    ];

    public function render($request, Throwable $exception)
    {
        if ($exception instanceof ModelNotFoundException) {
            $model = $exception->getModel();
            if (Str::endsWith($model, 'Texture')) {
                $exception = new ModelNotFoundException(trans('skinlib.non-existent'));
            }
        } elseif ($exception instanceof MissingScopeException) {
            return json($exception->getMessage(), 403);
        }

        return parent::render($request, $exception);
    }

    private WeakMap $references;

    protected function buildExceptionContext(Throwable $e)
    {
        $this->references ??= new WeakMap();
        $id = $this->references[$e] ??= bin2hex(random_bytes(8));

        return ['error_id' => $id] + parent::buildExceptionContext($e);
    }

    protected function convertExceptionToArray(Throwable $e)
    {
        $status = $this->isHttpException($e) ? $e->getStatusCode() : 500;
        $type = match (true) {
            $status < 500 => 'http',
            $e instanceof ConnectionException => 'upstream',
            $e instanceof \JsonException => 'format',
            $e instanceof \TypeError => 'type',
            default => 'server',
        };

        // Only publish fixed operation labels. Never serialize the raw frames.
        $trace = [];
        foreach ($e->getTrace() as $frame) {
            $class = $frame['class'] ?? '';
            $operation = match (true) {
                $class === Unzip::class => 'extract',
                $class === PendingRequest::class => 'outbound',
                $class === MarketController::class => match ($frame['function']) {
                    'fetch', 'marketData' => 'registry',
                    'download' => 'package',
                    default => null,
                },
                str_starts_with($class, 'App\\Http\\Controllers\\') => 'controller',
                str_starts_with($class, 'App\\Services\\') => 'service',
                default => null,
            };
            if ($operation !== null) {
                $trace[$operation] = $operation;
            }
            if (count($trace) === 4) {
                break;
            }
        }
        if (isset($trace['extract'])) {
            $type = 'archive';
        }

        return [
            'message' => Response::$statusTexts[$status] ?? 'Request failed',
            'exception' => true,
            'error_type' => $type,
            'error_id' => $this->references[$e] ?? null,
            'trace' => array_reverse(array_values($trace)),
        ];
    }
}
