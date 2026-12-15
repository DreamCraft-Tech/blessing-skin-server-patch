<?php

namespace Tests;

use App\Exceptions\Handler;
use Illuminate\Http\Request;

class HandlerTest extends TestCase
{
    public function testRenderAjaxException()
    {
        $this->getJson('/abc?token=private')->assertNotFound()
            ->assertJsonPath('message', 'Not Found')
            ->assertJsonPath('error_type', 'http')
            ->assertJsonPath('exception', true)
            ->assertJsonPath('error_id', null)
            ->assertDontSee('private');
    }

    public function testOnlyPublicFieldsAndLogReferenceAreReturned()
    {
        $handler = app(Handler::class);
        $request = Request::create('/abc?token=private');
        $request->headers->set('Accept', 'application/json');
        $error = new \TypeError('secret /home/site/.env <script>');
        $context = $handler->contextForException($error);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{16}$/', $context['error_id']);
        $this->assertSame([
            'message' => 'Internal Server Error',
            'exception' => true,
            'error_type' => 'type',
            'error_id' => $context['error_id'],
            'trace' => [],
        ], $handler->render($request, $error)->getData(true));
    }
}
